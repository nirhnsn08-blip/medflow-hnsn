-- ═══════════════════════════════════════════════════════════
-- PRESCRIÇÃO DA INTERNAÇÃO: "SEM LIBERAR" × "LIBERADA"
--
-- Saiu da auditoria de telas de 03/12/2026 (Valentrax × Tasy). No Tasy a
-- prescrição tem dois estados: enquanto o médico monta, ela está "sem
-- liberar" — só ele vê, pode mudar, pode jogar fora; ao liberar, vira
-- registro definitivo, que não se edita nem se apaga, só se inativa.
-- O Valentrax já tinha a segunda metade (`pep_prescricoes` é append-only)
-- e não tinha a primeira: a prescrição era montada só na memória da tela
-- e assinada direto. Fechar a aba, trocar de item, a sessão cair — e tudo
-- o que foi montado se perdia.
--
-- 💡 POR QUE UMA TABELA À PARTE, E NÃO UMA LINHA SEM `assinada_em`
--
--   · `pep_prescricoes` e `pep_prescricao_itens` não têm UPDATE nem DELETE,
--     de propósito. Rascunho é exatamente o que se muda e se joga fora.
--   · Todo mundo que lê essas tabelas (farmácia, aprazamento, Paciente 360,
--     alta) lê com a premissa de que o que está lá FOI PRESCRITO. Uma linha
--     de rascunho ali apareceria na fila de dispensação de alguém.
--   · "Só o autor vê" é regra de LINHA. Numa tabela própria ela vira uma
--     política simples (`user_id = auth.uid()`) — no banco, não na tela.
--
-- 💡 POR QUE LIBERAR É UMA FUNÇÃO, E NÃO TRÊS CHAMADAS
--
-- Liberar é: gravar o cabeçalho, gravar os itens, apagar o rascunho. Três
-- chamadas HTTP não têm transação entre si. Se a terceira falha, sobra um
-- rascunho de uma prescrição que já foi liberada — e quem o reabre libera
-- de novo, em dobro. Se a segunda falha, sobra uma prescrição liberada sem
-- itens, que substitui a de ontem e deixa o paciente sem prescrição. A
-- função faz as três de uma vez: ou tudo vale, ou nada muda.
--
-- 🔴 E ELA RECUSA LIBERAR EM CIMA DE PRESCRIÇÃO QUE NINGUÉM REVISOU.
-- Um rascunho nasce em cima da prescrição vigente daquele momento
-- (`base_prescricao_id`). Se, enquanto ele estava aberto, outro
-- profissional liberou uma prescrição nova, liberar o rascunho
-- substituiria a do colega sem que o autor a tivesse visto. A função
-- confere e recusa; a tela mostra a prescrição nova e pede revisão.
--
-- 🔒 QUEM PODE: o rascunho é de quem o escreveu (`user_id`, carimbado pelo
-- banco com `auth.uid()`), e gravar exige escrita no módulo `paciente` — o
-- mesmo de `pep_prescricoes`. A função é `security invoker`: as políticas
-- de `pep_prescricoes` e `pep_prescricao_itens` continuam valendo para quem
-- libera, exatamente como na assinatura direta.
--
-- ADITIVA. IDEMPOTENTE. Não toca em nenhuma tabela existente.
--
-- COMO DESFAZER:
--   drop function if exists public.pep_liberar_prescricao(bigint, text, text, text);
--   drop table if exists public.pep_prescricao_rascunhos;
-- ═══════════════════════════════════════════════════════════

set valentrax.quem = 'adauam';


create table if not exists public.pep_prescricao_rascunhos (
  id bigserial primary key,
  -- Dono do rascunho. O banco carimba; a tela nunca manda este campo.
  user_id uuid not null default auth.uid(),
  episodio_id bigint not null references public.pep_episodios(id) on delete cascade,
  prontuario text not null,
  tipo text not null default 'medica',          -- medica | enfermagem
  -- Os itens como a tela os monta: as mesmas chaves de `pep_prescricao_itens`.
  -- Chave a mais (a marca de "copiado da anterior") é ignorada ao liberar.
  itens jsonb not null default '[]'::jsonb,
  observacao text,
  -- A prescrição vigente quando o rascunho NASCEU. Nulo = não havia nenhuma.
  -- É com ela que a liberação confere se alguém liberou outra no meio.
  base_prescricao_id bigint references public.pep_prescricoes(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint pep_presc_rasc_itens_ck check (jsonb_typeof(itens) = 'array')
);

comment on table public.pep_prescricao_rascunhos is
  'Prescrição "sem liberar": só o autor vê, pode mudar e descartar. Liberar (pep_liberar_prescricao) grava em pep_prescricoes/itens e apaga o rascunho, numa transação.';

-- Um rascunho por pessoa por internação. Dois rascunhos do mesmo médico
-- para o mesmo paciente seriam duas versões da mesma intenção, e a tela
-- não teria como saber qual ele quis continuar.
create unique index if not exists pep_presc_rasc_uq
  on public.pep_prescricao_rascunhos (episodio_id, user_id);

-- `atualizado_em` é do banco, como `criado_em`: "salvo às 14h32" na tela
-- precisa ser a hora em que o banco recebeu, não a do relógio da estação.
create or replace function public.pep_presc_rasc_tocar()
returns trigger
language plpgsql
set search_path = public
as $tocar$
begin
  new.atualizado_em := now();
  -- O dono e o paciente não mudam: rascunho de outro paciente é outro rascunho.
  new.user_id := old.user_id;
  new.episodio_id := old.episodio_id;
  new.prontuario := old.prontuario;
  return new;
end;
$tocar$;

drop trigger if exists trg_pep_presc_rasc_tocar on public.pep_prescricao_rascunhos;
create trigger trg_pep_presc_rasc_tocar
  before update on public.pep_prescricao_rascunhos
  for each row execute function public.pep_presc_rasc_tocar();


-- ═══════════════════════════════════════════════════════════
-- RLS: SÓ O AUTOR
--
-- ⚠️ A LEITURA tem o nome e a condição que `gerar-rls.mjs` produz para
-- `@proprio` (`<tabela>_leitura`, `user_id = auth.uid()`). O
-- `migracao-rls-leitura.sql` apaga as políticas de SELECT e recria essa —
-- com o mesmo nome e a mesma condição, rodar um depois do outro não muda nada.
--
-- ⚠️ ESCRITA sem `for all`: `for all` incluiria SELECT e se somaria à
-- leitura (ver valentrax-rls-escrita-por-modulo).
-- ═══════════════════════════════════════════════════════════
alter table public.pep_prescricao_rascunhos enable row level security;

drop policy if exists pep_prescricao_rascunhos_leitura on public.pep_prescricao_rascunhos;
create policy pep_prescricao_rascunhos_leitura on public.pep_prescricao_rascunhos
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists pep_presc_rasc_ins on public.pep_prescricao_rascunhos;
create policy pep_presc_rasc_ins on public.pep_prescricao_rascunhos
  for insert to authenticated
  with check (user_id = auth.uid() and public.pode_editar('paciente'));

drop policy if exists pep_presc_rasc_upd on public.pep_prescricao_rascunhos;
create policy pep_presc_rasc_upd on public.pep_prescricao_rascunhos
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.pode_editar('paciente'));

-- Descartar o próprio rascunho não exige escrita no módulo: quem perdeu a
-- permissão precisa conseguir limpar o que deixou.
drop policy if exists pep_presc_rasc_del on public.pep_prescricao_rascunhos;
create policy pep_presc_rasc_del on public.pep_prescricao_rascunhos
  for delete to authenticated
  using (user_id = auth.uid());


-- ═══════════════════════════════════════════════════════════
-- LIBERAR: cabeçalho + itens + apagar o rascunho, numa transação só
--
-- A assinatura (nome, conselho, registro) vem da tela, como na assinatura
-- direta: é o retrato do cadastro NO MOMENTO de liberar (CFM 2.299/2021).
-- Devolve { prescricao_id, itens } — a tela confere que o número de itens
-- gravados é o número que ela mandou.
-- ═══════════════════════════════════════════════════════════
create or replace function public.pep_liberar_prescricao(
  p_rascunho_id       bigint,
  p_prescritor_nome   text,
  p_conselho          text,
  p_registro_conselho text
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $lib$
declare
  r        public.pep_prescricao_rascunhos;
  vigente  bigint;
  nova_id  bigint;
  n        int;
begin
  -- `for update`: dois cliques em "Liberar" não liberam duas vezes. O
  -- segundo espera o primeiro, e aí o rascunho já não existe.
  select * into r from public.pep_prescricao_rascunhos
   where id = p_rascunho_id
   for update;
  if not found then
    raise exception 'Rascunho não encontrado: ou já foi liberado, ou foi descartado, ou não é seu.';
  end if;

  if jsonb_array_length(r.itens) = 0 then
    raise exception 'Prescrição sem nenhum item não se libera: ela substituiria a anterior e deixaria o paciente sem prescrição.';
  end if;

  -- A vigente AGORA: a mais recente assinada que ninguém substituiu. Mesma
  -- regra de `prescricaoVigente` em src/clinico/prontuario.js.
  select p.id into vigente
    from public.pep_prescricoes p
   where p.episodio_id = r.episodio_id
     and p.assinada_em is not null
     and not exists (select 1 from public.pep_prescricoes q where q.substitui_id = p.id)
   order by p.assinada_em desc, p.id desc
   limit 1;

  if vigente is distinct from r.base_prescricao_id then
    raise exception 'PRESCRICAO_MUDOU: outra prescrição foi liberada para este paciente enquanto o rascunho estava aberto. Revise a prescrição atual antes de liberar.';
  end if;

  insert into public.pep_prescricoes
    (prontuario, episodio_id, tipo, data_referencia, inicio_em, assinada_em,
     substitui_id, observacao, prescritor_nome, conselho, registro_conselho, usuario)
  values
    (r.prontuario, r.episodio_id, r.tipo,
     -- data civil de São Paulo: o banco roda em UTC (ver pep-fase1).
     (now() at time zone 'America/Sao_Paulo')::date,
     now(), now(), vigente, r.observacao,
     p_prescritor_nome, p_conselho, p_registro_conselho, p_prescritor_nome)
  returning id into nova_id;

  -- `jsonb_populate_record` tipa cada chave pela coluna da tabela: dose
  -- "abc" num campo numérico derruba a liberação inteira, em vez de gravar
  -- metade. Chave que não é coluna é ignorada.
  insert into public.pep_prescricao_itens
    (prescricao_id, prontuario, episodio_id, tipo, medicamento_id, descricao,
     apresentacao, dose, dose_valor, dose_unidade, via, diluicao, velocidade_infusao,
     frequencia, frequencia_dia, intervalo_horas, duracao_dias, quantidade, unidade,
     se_necessario, condicao_sos, ordem, observacao, usuario)
  select nova_id, r.prontuario, r.episodio_id, coalesce(i.tipo, 'medicamento'), i.medicamento_id,
         i.descricao, i.apresentacao, i.dose, i.dose_valor, i.dose_unidade, i.via, i.diluicao,
         i.velocidade_infusao, i.frequencia, i.frequencia_dia, i.intervalo_horas, i.duracao_dias,
         i.quantidade, i.unidade, coalesce(i.se_necessario, false), i.condicao_sos,
         (e.n - 1)::int, i.observacao, p_prescritor_nome
    from jsonb_array_elements(r.itens) with ordinality as e(j, n),
         lateral jsonb_populate_record(null::public.pep_prescricao_itens, e.j) as i;
  get diagnostics n = row_count;

  delete from public.pep_prescricao_rascunhos where id = r.id;

  return jsonb_build_object('prescricao_id', nova_id, 'itens', n);
end;
$lib$;

grant execute on function public.pep_liberar_prescricao(bigint, text, text, text) to authenticated;


insert into public.migracoes_aplicadas (arquivo)
values ('migracao-pep-prescricao-rascunho.sql') on conflict do nothing;

reset valentrax.quem;

notify pgrst, 'reload schema';


-- ───────────────────────────────────────────────────────────
-- CONFERÊNCIA (um resultado só: o SQL Editor mostra a última consulta)
-- ───────────────────────────────────────────────────────────
select item, case when ok then '✅' else '❌' end as situacao from (
  select 'tabela pep_prescricao_rascunhos' as item,
         to_regclass('public.pep_prescricao_rascunhos') is not null as ok
  union all
  select 'RLS ligado',
         coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.pep_prescricao_rascunhos')), false)
  union all
  select 'política ' || pol,
         exists (select 1 from pg_policies where schemaname = 'public'
                  and tablename = 'pep_prescricao_rascunhos' and policyname = pol)
    from unnest(array['pep_prescricao_rascunhos_leitura', 'pep_presc_rasc_ins',
                      'pep_presc_rasc_upd', 'pep_presc_rasc_del']) pol
  union all
  select 'leitura só do autor',
         exists (select 1 from pg_policies where schemaname = 'public'
                  and tablename = 'pep_prescricao_rascunhos' and cmd = 'SELECT'
                  and qual like '%auth.uid()%')
     and not exists (select 1 from pg_policies where schemaname = 'public'
                  and tablename = 'pep_prescricao_rascunhos' and cmd in ('SELECT', 'ALL')
                  and qual not like '%auth.uid()%')
  union all
  select 'função pep_liberar_prescricao',
         exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'pep_liberar_prescricao')
) t;
