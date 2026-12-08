-- ═══════════════════════════════════════════════════════════
-- DIAGNÓSTICOS E LISTA DE PROBLEMAS DO PACIENTE
--
-- Saiu da auditoria de telas de 03/12/2026 (Valentrax × Tasy), onda 2.
-- No Tasy o prontuário tem o item "Diagnóstico": CID, hipótese ou
-- definitivo, desde quando, quem registrou, e o que já foi resolvido. No
-- Valentrax a internação só tinha o CID de entrada (`pep_episodios.
-- cid_principal`), e as comorbidades viviam no texto da anamnese.
--
-- 💡 A TABELA JÁ EXISTIA — e nenhuma tela gravava nela.
--
-- `pep_condicoes` nasceu na pep-fase1 com o desenho certo: do PACIENTE (e
-- não da internação — a hipertensão não acaba na alta), append-only, com
-- `corrige_id` para mudar sem apagar. A farmácia e a regra de "paciente
-- em sonda" já a LEEM. Faltava quem escrevesse — e duas coisas que o
-- diagnóstico precisa e a tabela não tinha:
--
--   · `certeza`     hipótese × confirmado. É o que o médico mais muda: a
--                   pneumonia "a esclarecer" da admissão vira confirmada no
--                   terceiro dia, ou é descartada. Não é a `situacao`
--                   (ativa/resolvida), que diz se o problema ainda existe.
--   · `episodio_id` a internação em que foi registrado. O problema segue
--                   sendo do paciente; o elo só diz de onde veio.
--
-- 🔴 UMA CORREÇÃO POR REGISTRO (índice único em `corrige_id`).
--
-- A lista que vale é o fim de cada cadeia de correções. Se dois
-- profissionais resolverem o mesmo problema ao mesmo tempo, as duas
-- correções sobreviveriam — e o problema apareceria DUAS vezes, uma
-- resolvida e outra não. O índice faz a segunda gravação falhar, e a tela
-- manda recarregar. Mesma ideia do PRESCRICAO_MUDOU da liberação.
--
-- As checagens de vocabulário entram NOT VALID: valem para toda linha
-- nova e não reprovam linha antiga que ninguém conferiu.
--
-- ADITIVA. IDEMPOTENTE. Nenhuma linha existente muda.
--
-- COMO DESFAZER:
--   drop index if exists public.pep_cond_corrige_unico;
--   alter table public.pep_condicoes
--     drop constraint if exists pep_cond_categoria_ck,
--     drop constraint if exists pep_cond_situacao_ck,
--     drop constraint if exists pep_cond_certeza_ck,
--     drop constraint if exists pep_cond_cid_ck,
--     drop column if exists certeza, drop column if exists episodio_id;
-- ═══════════════════════════════════════════════════════════

set valentrax.quem = 'adauam';

alter table public.pep_condicoes
  add column if not exists certeza text,
  add column if not exists episodio_id bigint references public.pep_episodios(id) on delete set null;

comment on column public.pep_condicoes.certeza is
  'Só para diagnóstico: hipotese | confirmado. Confirmar é gravar uma correção (corrige_id), nunca update.';
comment on column public.pep_condicoes.episodio_id is
  'Internação em que foi registrado. A condição é do PACIENTE (prontuario); o elo diz só a origem.';

create index if not exists pep_cond_episodio_idx on public.pep_condicoes (episodio_id);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'pep_cond_categoria_ck') then
    alter table public.pep_condicoes add constraint pep_cond_categoria_ck
      check (categoria in ('comorbidade','diagnostico','precaucao','dispositivo','limitacao',
                           'risco','habito','historico_cirurgico')) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pep_cond_situacao_ck') then
    alter table public.pep_condicoes add constraint pep_cond_situacao_ck
      check (situacao in ('ativa','resolvida','descartada','inativa')) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pep_cond_certeza_ck') then
    alter table public.pep_condicoes add constraint pep_cond_certeza_ck
      check (certeza is null or certeza in ('hipotese','confirmado')) not valid;
  end if;
  -- CID-10 como o resto do sistema grava (faturamento, AIH): letra, dois
  -- dígitos e a subcategoria opcional, sem ponto — "J189", não "J18.9".
  if not exists (select 1 from pg_constraint where conname = 'pep_cond_cid_ck') then
    alter table public.pep_condicoes add constraint pep_cond_cid_ck
      check (cid is null or cid ~ '^[A-Z][0-9]{2}[0-9]?$') not valid;
  end if;
end $$;

-- O índice único só nasce se o banco já não tiver duas correções do mesmo
-- registro. Se tiver, NÃO falha a migração: avisa, e a conferência abaixo
-- mostra ❌ — limpar à mão é decisão de quem conhece o caso.
do $$ begin
  if exists (select 1 from pg_class where relname = 'pep_cond_corrige_unico') then
    null;
  elsif exists (select corrige_id from public.pep_condicoes
                 where corrige_id is not null group by corrige_id having count(*) > 1) then
    raise notice 'pep_condicoes tem registro corrigido duas vezes: índice único NÃO criado.';
  else
    create unique index pep_cond_corrige_unico on public.pep_condicoes (corrige_id)
      where corrige_id is not null;
  end if;
end $$;


insert into public.migracoes_aplicadas (arquivo)
values ('migracao-pep-condicoes-diagnostico.sql') on conflict do nothing;

reset valentrax.quem;

notify pgrst, 'reload schema';


-- ───────────────────────────────────────────────────────────
-- CONFERÊNCIA (um resultado só: o SQL Editor mostra a última consulta)
-- ───────────────────────────────────────────────────────────
select item, case when ok then '✅' else '❌' end as situacao from (
  select 'coluna ' || c as item,
         exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'pep_condicoes'
                    and column_name = c) as ok
    from unnest(array['certeza','episodio_id']) c
  union all
  select 'checagem ' || k,
         exists (select 1 from pg_constraint where conname = k)
    from unnest(array['pep_cond_categoria_ck','pep_cond_situacao_ck',
                      'pep_cond_certeza_ck','pep_cond_cid_ck']) k
  union all
  -- 🔴 sem ele, duas correções simultâneas duplicam o problema na lista.
  select 'uma correção por registro (índice único)',
         exists (select 1 from pg_class where relname = 'pep_cond_corrige_unico')
  union all
  select 'migração anotada no registro',
         exists (select 1 from public.migracoes_aplicadas
                  where arquivo = 'migracao-pep-condicoes-diagnostico.sql')
) x;
