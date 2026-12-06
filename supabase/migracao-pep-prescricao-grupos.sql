-- ═══════════════════════════════════════════════════════════
-- PRESCRIÇÃO EM GRUPOS: SOLUÇÕES E GASOTERAPIA
--
-- Saiu da auditoria de telas de 03/12/2026 (Valentrax × Tasy), onda 2.
-- No Tasy a prescrição é montada em grupos — Nutrição, Soluções e
-- medicamentos, Gasoterapia, Cuidados e procedimentos — e a solução tem
-- diluente, volume e tempo, com a vazão CALCULADA. No Valentrax, soro e
-- oxigênio só cabiam em texto livre: "SF 0,9% 1000 mL 12/12h" na
-- descrição, e a vazão na cabeça de quem lê.
--
-- 💡 O QUE JÁ EXISTIA E NUNCA TEVE CAMPO
--
-- `diluicao`, `velocidade_infusao` e `condicao_sos` estão em
-- `pep_prescricao_itens` desde a pep-fase1 — e estavam na lista de
-- "colunas sem campo" (src/colunas-sem-input.test.js). Esta onda dá campo
-- às três: `diluicao` guarda o DILUENTE ("SF 0,9%"), `velocidade_infusao`
-- o texto da vazão como a enfermagem lê ("83 mL/h · 28 gotas/min").
--
-- 💡 POR QUE NÚMEROS E NÃO SÓ O TEXTO
--
-- O texto serve para ler; o número serve para CONTAR. O balanço hídrico
-- (próximo item da onda 2) soma o que entrou por via venosa — e só soma se
-- o volume e a vazão forem número. Uma prescrição de "1000 mL 12/12h" em
-- texto livre não entra em conta nenhuma.
--
-- 🔴 A LIBERAÇÃO É RECRIADA AQUI, e não é detalhe.
--
-- `pep_liberar_prescricao` (migracao-pep-prescricao-rascunho.sql) lê o
-- item do rascunho por `jsonb_populate_record`, mas INSERE com a lista de
-- colunas escrita à mão. Sem recriá-la, o médico montaria o soro com
-- volume e tempo, o rascunho guardaria tudo, e a prescrição LIBERADA
-- sairia sem volume, sem vazão e sem o dispositivo do O₂ — sem erro
-- nenhum. A função abaixo é a mesma, com as oito colunas a mais; há teste
-- (supabase/prescricao-grupos.test.js) que libera um soro e confere cada
-- coluna na prescrição liberada.
--
-- ADITIVA. IDEMPOTENTE. Nenhuma linha existente muda: as colunas novas
-- nascem nulas (e `continuo`, falso) e as checagens só olham valor
-- preenchido.
--
-- COMO DESFAZER:
--   alter table public.pep_prescricao_itens
--     drop column if exists volume_ml, drop column if exists tempo_infusao_min,
--     drop column if exists vazao_ml_h, drop column if exists continuo,
--     drop column if exists o2_dispositivo, drop column if exists o2_fluxo_l_min,
--     drop column if exists o2_fio2, drop column if exists spo2_alvo;
--   e rodar de novo a função de migracao-pep-prescricao-rascunho.sql.
-- ═══════════════════════════════════════════════════════════

set valentrax.quem = 'adauam';

alter table public.pep_prescricao_itens
  add column if not exists volume_ml numeric,
  add column if not exists tempo_infusao_min numeric,
  add column if not exists vazao_ml_h numeric,
  add column if not exists continuo boolean not null default false,
  add column if not exists o2_dispositivo text,
  add column if not exists o2_fluxo_l_min numeric,
  add column if not exists o2_fio2 numeric,
  add column if not exists spo2_alvo numeric;

comment on column public.pep_prescricao_itens.volume_ml is
  'Volume total da solução, em mL (diluente + medicamento, como prescrito). Número para o balanço hídrico.';
comment on column public.pep_prescricao_itens.tempo_infusao_min is
  'Tempo em que cada volume deve correr, em minutos. Com o volume, dá a vazão.';
comment on column public.pep_prescricao_itens.vazao_ml_h is
  'Vazão em mL/h, calculada pela tela a partir de volume e tempo (ou prescrita direto, em solução contínua).';
comment on column public.pep_prescricao_itens.continuo is
  'Corre sem parar (soro de manutenção, O₂ contínuo): não gera horário de aprazamento.';
comment on column public.pep_prescricao_itens.o2_dispositivo is
  'Gasoterapia: cateter | mascara | venturi | reservatorio | vni | tot | traqueo — o mesmo vocabulário dos sinais vitais.';
comment on column public.pep_prescricao_itens.o2_fluxo_l_min is 'Gasoterapia: fluxo em L/min.';
comment on column public.pep_prescricao_itens.o2_fio2 is 'Gasoterapia: FiO₂ em % (Venturi, VNI, ventilação).';
comment on column public.pep_prescricao_itens.spo2_alvo is 'Gasoterapia: SpO₂ alvo (mínimo), em %.';

-- Faixas que só um erro de digitação ultrapassa. Recusar aqui, e não só na
-- tela, porque a prescrição liberada não se corrige: um "830 mL/h" que
-- passou vira registro definitivo e chega à bomba de infusão.
--
-- ⚠️ Faixas LARGAS de propósito: o banco recusa o impossível, a tela avisa
-- o incomum. 1000 mL/h é incomum e possível (reposição volêmica).
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'pep_pitem_volume_ck') then
    alter table public.pep_prescricao_itens add constraint pep_pitem_volume_ck
      check (volume_ml is null or (volume_ml > 0 and volume_ml <= 5000));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pep_pitem_tempo_ck') then
    alter table public.pep_prescricao_itens add constraint pep_pitem_tempo_ck
      check (tempo_infusao_min is null or (tempo_infusao_min > 0 and tempo_infusao_min <= 1440));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pep_pitem_vazao_ck') then
    alter table public.pep_prescricao_itens add constraint pep_pitem_vazao_ck
      check (vazao_ml_h is null or (vazao_ml_h > 0 and vazao_ml_h <= 3000));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pep_pitem_o2_fluxo_ck') then
    alter table public.pep_prescricao_itens add constraint pep_pitem_o2_fluxo_ck
      check (o2_fluxo_l_min is null or (o2_fluxo_l_min > 0 and o2_fluxo_l_min <= 80));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pep_pitem_o2_fio2_ck') then
    alter table public.pep_prescricao_itens add constraint pep_pitem_o2_fio2_ck
      check (o2_fio2 is null or (o2_fio2 >= 21 and o2_fio2 <= 100));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pep_pitem_spo2_alvo_ck') then
    alter table public.pep_prescricao_itens add constraint pep_pitem_spo2_alvo_ck
      check (spo2_alvo is null or (spo2_alvo >= 80 and spo2_alvo <= 100));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pep_pitem_o2_disp_ck') then
    alter table public.pep_prescricao_itens add constraint pep_pitem_o2_disp_ck
      check (o2_dispositivo is null
             or o2_dispositivo in ('cateter','mascara','venturi','reservatorio','vni','tot','traqueo'));
  end if;
end $$;


-- ═══════════════════════════════════════════════════════════
-- A LIBERAÇÃO, COM AS COLUNAS NOVAS
--
-- Idêntica à de migracao-pep-prescricao-rascunho.sql (mesma assinatura,
-- mesmas recusas, mesma transação) — só a lista do INSERT dos itens
-- cresceu. `continuo` vem com `coalesce(…, false)` pelo mesmo motivo de
-- `se_necessario`: item de rascunho antigo não tem a chave.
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
     se_necessario, condicao_sos, ordem, observacao, usuario,
     volume_ml, tempo_infusao_min, vazao_ml_h, continuo,
     o2_dispositivo, o2_fluxo_l_min, o2_fio2, spo2_alvo)
  select nova_id, r.prontuario, r.episodio_id, coalesce(i.tipo, 'medicamento'), i.medicamento_id,
         i.descricao, i.apresentacao, i.dose, i.dose_valor, i.dose_unidade, i.via, i.diluicao,
         i.velocidade_infusao, i.frequencia, i.frequencia_dia, i.intervalo_horas, i.duracao_dias,
         i.quantidade, i.unidade, coalesce(i.se_necessario, false), i.condicao_sos,
         (e.n - 1)::int, i.observacao, p_prescritor_nome,
         i.volume_ml, i.tempo_infusao_min, i.vazao_ml_h, coalesce(i.continuo, false),
         i.o2_dispositivo, i.o2_fluxo_l_min, i.o2_fio2, i.spo2_alvo
    from jsonb_array_elements(r.itens) with ordinality as e(j, n),
         lateral jsonb_populate_record(null::public.pep_prescricao_itens, e.j) as i;
  get diagnostics n = row_count;

  delete from public.pep_prescricao_rascunhos where id = r.id;

  return jsonb_build_object('prescricao_id', nova_id, 'itens', n);
end;
$lib$;

grant execute on function public.pep_liberar_prescricao(bigint, text, text, text) to authenticated;


insert into public.migracoes_aplicadas (arquivo)
values ('migracao-pep-prescricao-grupos.sql') on conflict do nothing;

reset valentrax.quem;

notify pgrst, 'reload schema';


-- ───────────────────────────────────────────────────────────
-- CONFERÊNCIA (um resultado só: o SQL Editor mostra a última consulta)
-- ───────────────────────────────────────────────────────────
select item, case when ok then '✅' else '❌' end as situacao from (
  select 'coluna ' || c as item,
         exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'pep_prescricao_itens'
                    and column_name = c) as ok
    from unnest(array['volume_ml','tempo_infusao_min','vazao_ml_h','continuo',
                      'o2_dispositivo','o2_fluxo_l_min','o2_fio2','spo2_alvo']) c
  union all
  select 'checagem ' || k,
         exists (select 1 from pg_constraint where conname = k)
    from unnest(array['pep_pitem_volume_ck','pep_pitem_tempo_ck','pep_pitem_vazao_ck',
                      'pep_pitem_o2_fluxo_ck','pep_pitem_o2_fio2_ck','pep_pitem_spo2_alvo_ck',
                      'pep_pitem_o2_disp_ck']) k
  union all
  -- 🔴 a liberação recriada: sem isto, o soro sai liberado sem volume.
  select 'liberação copia as colunas novas',
         exists (select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace
                  where s.nspname = 'public' and p.proname = 'pep_liberar_prescricao'
                    and p.prosrc like '%o2_dispositivo%' and p.prosrc like '%vazao_ml_h%')
  union all
  select 'migração anotada no registro',
         exists (select 1 from public.migracoes_aplicadas
                  where arquivo = 'migracao-pep-prescricao-grupos.sql')
) x;
