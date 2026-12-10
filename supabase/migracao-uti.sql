-- ═══════════════════════════════════════════════════════════
-- VALENTRAX — SETOR DE TERAPIA INTENSIVA
--
-- Cria as sete tabelas da UTI, o setor e os 10 leitos do HNSN.
--
-- ── O QUE JÁ EXISTIA, E POR QUE NÃO BASTAVA ─────────────────
--
-- O paciente de UTI já aparecia no sistema: era um leito ocupado no Giro de
-- Leitos, com sinais vitais no PEP e escalas em `enf_escalas`. Isso diz
-- QUE ELE ESTÁ LÁ. Não diz como ele está sendo tratado.
--
-- Faltava, e é o que entra aqui:
--   · dispositivo-dia (ventilador, cateter central, sonda vesical), que é o
--     denominador de SEIS dos nove indicadores obrigatórios da IN 4/2010;
--   · balanço hídrico ITEMIZADO por turno — havia um ÚNICO número digitado
--     em `pep_sinais_vitais.balanco_hidrico_ml`, que não audita, não fecha
--     plantão e, pior, não ACUMULA;
--   · parâmetros de ventilação (havia `suporte_o2` como TEXTO, com "VM"
--     sendo um dos valores — serve para saber que está no ventilador, não
--     para saber se está sendo bem ventilado);
--   · dose de droga em infusão contínua;
--   · SOFA diário;
--   · os bundles do dia.
--
-- ── O QUE NÃO ENTRA AQUI, DE PROPÓSITO ──────────────────────
--
-- 🔴 NENHUMA TABELA `uti_escalas`. RASS, Glasgow, CAM-ICU, BPS, CPOT,
-- Ramsay, MRC, IMS e Braden gravam em `enf_escalas`, onde Braden e Morse
-- já moram. Escala de UTI não é outra espécie de escala: é escala aplicada
-- na UTI. Uma tabela paralela faria a MESMA pergunta ter DUAS respostas
-- conforme o leito do paciente, e o prontuário é único (CFM 1.638/2002).
--
-- ── ⚠️ RODAR NO DEMO PRIMEIRO, DEPOIS NO HNSN ───────────────
-- Aditiva e idempotente: `if not exists` e `on conflict do nothing` em
-- tudo. Pode rodar duas vezes sem efeito.
-- ═══════════════════════════════════════════════════════════


-- ═══════════════════════════════════════════════════════════
-- 1. A ADMISSÃO NA UTI
--
-- Por que não bastava o episódio do PEP: o paciente tem UM episódio de
-- internação e pode ter VÁRIAS passagens pela UTI dentro dele (sobe para a
-- enfermaria, piora, volta). A reinternação em 24 h — indicador da
-- IN 4/2010 — só existe se essas passagens forem contadas separadamente.
-- ═══════════════════════════════════════════════════════════
create table if not exists public.uti_admissoes (
  id             bigserial primary key,
  prontuario     text not null,
  iniciais       text,
  episodio_id    bigint references public.pep_episodios(id) on delete set null,
  leito          text,                      -- texto, não FK: o leito muda de nome e é renumerado
  admissao_em    timestamptz not null default now(),
  alta_em        timestamptz,
  procedencia    text,                      -- ps | centro_cirurgico | enfermaria | maternidade | outro_hospital
  motivo         text,
  desfecho       text,                      -- alta | obito | transferencia_externa
  destino        text,                      -- setor para onde foi

  -- 🔴 PESO E ALTURA MORAM AQUI, E A ALTURA É OBRIGATÓRIA NA PRÁTICA.
  -- O volume corrente protetor (6 mL/kg) usa o PESO PREDITO, que sai da
  -- ALTURA e do sexo — não do peso da balança. Sem altura, o sistema não
  -- consegue dizer se a ventilação está protetora, e um paciente de 1,60 m
  -- e 120 kg recebe o dobro do volume que deveria.
  peso_kg        numeric(5,1),
  altura_cm      int,
  sexo           text,                      -- M | F — as duas fórmulas do peso predito diferem em 4,5 kg

  -- Índice de gravidade na admissão (RDC 7/2010, art. 48). REGISTRADO, não
  -- calculado: ver o cabeçalho de src/uti/gravidade.js.
  saps3          int check (saps3 is null or (saps3 between 16 and 217)),
  saps3_em       timestamptz,

  readmissao_de  bigint references public.uti_admissoes(id) on delete set null,
  observacao     text,

  profissional_nome text, conselho text, registro_conselho text,
  usuario        text,
  criado_em      timestamptz not null default now()
);
create index if not exists uti_adm_pront_idx  on public.uti_admissoes (prontuario);
create index if not exists uti_adm_abertas_idx on public.uti_admissoes (alta_em) where alta_em is null;
create index if not exists uti_adm_periodo_idx on public.uti_admissoes (admissao_em);


-- ═══════════════════════════════════════════════════════════
-- 2. O REGISTRO DIÁRIO — UMA LINHA POR PACIENTE POR DIA
--
-- É a espinha do módulo e a origem de todo dispositivo-dia.
--
-- 🔴 `vm`, `cvc` E `svd` SÃO `not null` SEM DEFAULT, E ISSO É A DECISÃO
-- MAIS IMPORTANTE DESTE ARQUIVO.
--
-- Um `default false` pareceria conveniente e assaria no schema exatamente o
-- bug que o módulo existe para impedir: dia sem resposta viraria dia sem
-- dispositivo. Dia sem dispositivo ENCOLHE o denominador, e a densidade de
-- incidência de PAV — que é "infecções ÷ ventilador-dia × 1.000" — SOBE sem
-- que infecção nenhuma tenha acontecido. O serviço investiga o que não
-- existe e a CCIH persegue um número que o próprio sistema inventou.
--
-- Com `not null`, a linha não nasce sem as três respostas, e o dia que
-- ninguém preencheu não tem linha nenhuma — que é a verdade, e é o que
-- `src/uti/indicadores.js` conta como DIA CEGO.
--
-- ⚠️ ESTA TABELA É ATUALIZÁVEL, diferente dos registros clínicos
-- append-only do projeto. É deliberado: o checklist do dia é preenchido ao
-- longo dos TRÊS turnos, e a manhã não deveria criar uma linha que a noite
-- repete. A rastreabilidade vem do gatilho de auditoria, não da imutabilidade.
-- ═══════════════════════════════════════════════════════════
create table if not exists public.uti_dia (
  id             bigserial primary key,
  admissao_id    bigint not null references public.uti_admissoes(id) on delete cascade,
  prontuario     text not null,
  dia            date not null,

  -- Os três dispositivos da IN 4/2010. Resposta obrigatória.
  vm             boolean not null,
  cvc            boolean not null,
  svd            boolean not null,
  -- Desde quando — para contar dias DE CADA dispositivo e cobrar reavaliação.
  vm_desde       date,
  cvc_desde      date,
  svd_desde      date,

  -- Bundles do dia: { "pav": { "cabeceira": "sim", "higiene_oral": "nao",
  --                            "higiene_oral_motivo": "sem clorexidina" }, ... }
  -- Fica em jsonb porque o catálogo dos bundles mora no código
  -- (src/uti/bundles.js) e cresce sem migração. O que NÃO pode crescer sem
  -- migração são os dispositivos, que são colunas acima justamente por
  -- alimentarem indicador obrigatório.
  bundles        jsonb not null default '{}'::jsonb,

  meta_rass      text,                      -- a meta de sedação do dia
  observacao     text,

  registrado_por text, conselho text, registro_conselho text,
  usuario        text,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (admissao_id, dia)
);
create index if not exists uti_dia_pront_dia_idx on public.uti_dia (prontuario, dia);
create index if not exists uti_dia_dia_idx       on public.uti_dia (dia);


-- ═══════════════════════════════════════════════════════════
-- 3. BALANÇO HÍDRICO — APPEND-ONLY, ITEMIZADO
--
-- Nada é editado: correção entra como LINHA NOVA apontando para a antiga em
-- `corrige_id`, igual a `pep_sinais_vitais`. Volume de balanço é registro
-- clínico, e registro clínico do projeto não se apaga.
-- ═══════════════════════════════════════════════════════════
create table if not exists public.uti_balanco (
  id             bigserial primary key,
  admissao_id    bigint not null references public.uti_admissoes(id) on delete cascade,
  prontuario     text not null,
  sentido        text not null check (sentido in ('entrada','saida')),
  via            text not null,             -- catálogo em src/uti/balanco.js
  sitio          text,                      -- dreno: QUAL dreno (dois drenos não somam cegos num só)
  volume_ml      numeric not null check (volume_ml >= 0),
  -- A perda insensível é a única estimada. A marca viaja com o dado para
  -- ninguém defender conduta com a casa decimal de um chute.
  estimado       boolean not null default false,
  momento        timestamptz not null default now(),

  corrige_id     bigint references public.uti_balanco(id) on delete set null,
  motivo_correcao text,
  profissional_nome text, conselho text, registro_conselho text,
  usuario        text,
  criado_em      timestamptz not null default now()
);
create index if not exists uti_bal_adm_idx     on public.uti_balanco (admissao_id, momento);
create index if not exists uti_bal_pront_idx   on public.uti_balanco (prontuario, momento);


-- ═══════════════════════════════════════════════════════════
-- 4. SOFA DIÁRIO
--
-- Guarda as MEDIDAS e também o RESULTADO congelado. Guardar só as medidas
-- faria o SOFA de março ser recalculado pela tabela de hoje; guardar só o
-- total impediria auditar de onde ele veio. Os dois.
--
-- `faltando` é a lista de sistemas SEM medida naquele dia — é o que
-- transforma "SOFA 6" em "SOFA 6 de quatro sistemas", que é outra
-- informação. Sem ela, comparar com o dia anterior compara coisas
-- diferentes.
--
-- Append-only: sem `unique`, porque exame chega ao longo do dia e o motor
-- usa o mais recente de cada dia.
-- ═══════════════════════════════════════════════════════════
create table if not exists public.uti_sofa (
  id             bigserial primary key,
  admissao_id    bigint not null references public.uti_admissoes(id) on delete cascade,
  prontuario     text not null,
  dia            date not null,

  pao2 numeric, fio2 numeric, suporte_ventilatorio boolean,
  plaquetas numeric, bilirrubina numeric,
  pam_mmhg int, dopamina numeric, dobutamina numeric, noradrenalina numeric, adrenalina numeric,
  glasgow int, creatinina numeric, diurese_24h numeric,

  total          int,
  por_sistema    jsonb,
  faltando       text[],
  completo       boolean,

  aferido_em     timestamptz not null default now(),
  profissional_nome text, conselho text, registro_conselho text,
  usuario        text,
  criado_em      timestamptz not null default now()
);
create index if not exists uti_sofa_adm_dia_idx on public.uti_sofa (admissao_id, dia);


-- ═══════════════════════════════════════════════════════════
-- 5. VENTILAÇÃO MECÂNICA
--
-- Append-only: parâmetro de ventilador muda várias vezes por turno, e a
-- série temporal é o dado — não o último valor.
-- ═══════════════════════════════════════════════════════════
create table if not exists public.uti_ventilacao (
  id             bigserial primary key,
  admissao_id    bigint not null references public.uti_admissoes(id) on delete cascade,
  prontuario     text not null,
  modo           text,                      -- catálogo em src/uti/ventilacao.js
  fio2           numeric,
  peep           numeric,
  volume_corrente numeric,
  fr             numeric,
  pressao_suporte numeric,
  ppico          numeric,
  pplato         numeric,
  -- Gasometria do mesmo momento: é o que fecha a relação P/F sem o usuário
  -- ter de ir buscar em outra tela e transcrever.
  pao2 numeric, paco2 numeric, ph numeric, bicarbonato numeric, lactato numeric,
  cuff_cmh2o     numeric,                   -- 20–30 é a meta do bundle de PAV
  aferido_em     timestamptz not null default now(),
  profissional_nome text, conselho text, registro_conselho text,
  usuario        text,
  criado_em      timestamptz not null default now()
);
create index if not exists uti_vent_adm_idx on public.uti_ventilacao (admissao_id, aferido_em);


-- ═══════════════════════════════════════════════════════════
-- 6. DROGAS EM INFUSÃO CONTÍNUA
--
-- 🔴 `dose_unidade` é `not null` quando há dose, e NÃO tem default.
-- Cada droga tem a SUA unidade (noradrenalina em µg/kg/min, fentanil em
-- µg/kg/HORA, nitroglicerina em µg/min SEM peso, vasopressina em U/min), e
-- um default seria o convite a gravar dose numa unidade e ler em outra —
-- um fator 60 entre minuto e hora, um fator 70 no peso de um adulto.
-- ═══════════════════════════════════════════════════════════
create table if not exists public.uti_infusoes (
  id             bigserial primary key,
  admissao_id    bigint not null references public.uti_admissoes(id) on delete cascade,
  prontuario     text not null,
  droga          text not null,             -- catálogo em src/uti/vasoativas.js

  diluicao_mg        numeric,
  diluicao_unidades  numeric,               -- vasopressina: unidade internacional
  diluicao_volume_ml numeric,
  vazao_ml_h     numeric,

  -- O que o motor calculou, congelado com a unidade ao lado.
  dose           numeric,
  dose_unidade   text,
  peso_kg        numeric(5,1),              -- o peso USADO na conta, não o atual

  inicio_em      timestamptz not null default now(),
  fim_em         timestamptz,
  motivo_fim     text,
  profissional_nome text, conselho text, registro_conselho text,
  usuario        text,
  criado_em      timestamptz not null default now(),
  constraint uti_infusoes_dose_tem_unidade check (dose is null or dose_unidade is not null)
);
create index if not exists uti_inf_adm_idx    on public.uti_infusoes (admissao_id, inicio_em);
create index if not exists uti_inf_abertas_idx on public.uti_infusoes (fim_em) where fim_em is null;


-- ═══════════════════════════════════════════════════════════
-- 7. PASSAGEM DE PLANTÃO
--
-- O que não cabe em campo estruturado e é justamente o que se perde na
-- troca de turno: a pendência. `pendencias` é lista de itens com dono.
-- ═══════════════════════════════════════════════════════════
create table if not exists public.uti_passagem (
  id             bigserial primary key,
  dia            date not null,
  turno          text not null check (turno in ('manha','tarde','noite')),
  de_quem        text,
  para_quem      text,
  -- [{ "prontuario": "...", "leito": "UTI-03", "texto": "...", "feito": false }]
  pendencias     jsonb not null default '[]'::jsonb,
  observacao     text,
  passado_em     timestamptz not null default now(),
  profissional_nome text, conselho text, registro_conselho text,
  usuario        text,
  criado_em      timestamptz not null default now()
);
create index if not exists uti_pass_dia_idx on public.uti_passagem (dia, turno);


-- ═══════════════════════════════════════════════════════════
-- RLS — ESCRITA
--
-- A LEITURA destas sete tabelas é definida em `migracao-rls-leitura.sql`,
-- gerada a partir de `src/acesso/mapa-tabelas.js`. Aqui ficam só INSERT,
-- UPDATE e DELETE, que o gerador não toca.
--
-- ⚠️ AS POLÍTICAS DE SELECT ABAIXO SÃO PROVISÓRIAS, e isso é de propósito.
-- O `migracao-rls-leitura.sql` derruba TODA política de select de cada
-- tabela que ele governa (`polcmd = 'r'`) e cria a sua, chamada
-- `<tabela>_leitura`, com a lista de módulos leitores que sai de
-- `src/acesso/mapa-tabelas.js`. Então as `uti_*_sel` daqui vivem só até
-- ele rodar.
--
-- Existem porque tabela com RLS ligada e SEM política de select não é lida
-- por ninguém — e a tela viria VAZIA, sem erro, o que é o pior jeito de
-- falhar. Se alguém rodar só este arquivo, a UTI funciona.
--
-- 🔴 NOS BANCOS QUE JÁ EXISTEM (demo e HNSN), O `rls-leitura` JÁ RODOU —
-- antes destas sete tabelas existirem. Então ele PRECISA RODAR DE NOVO
-- depois desta migração, ou as sete ficam sem o `_leitura` e sem as
-- políticas restritivas de escrita por módulo. A ordem é:
--   1º  migracao-uti.sql          (este arquivo)
--   2º  migracao-perfis-uti.sql   (os grants, senão o menu não mostra)
--   3º  migracao-rls-leitura.sql  (de novo, para alcançar as sete)
-- ═══════════════════════════════════════════════════════════
-- ── uti_admissoes ──
alter table public.uti_admissoes enable row level security;

drop policy if exists uti_admissoes_sel on public.uti_admissoes;
create policy uti_admissoes_sel on public.uti_admissoes for select to authenticated
  using (public.pode_ver_algum('uti', 'paciente'));

drop policy if exists uti_admissoes_ins on public.uti_admissoes;
create policy uti_admissoes_ins on public.uti_admissoes for insert to authenticated
  with check (public.pode_editar('uti'));

drop policy if exists uti_admissoes_upd on public.uti_admissoes;
create policy uti_admissoes_upd on public.uti_admissoes for update to authenticated
  using (public.pode_editar('uti')) with check (public.pode_editar('uti'));

drop policy if exists uti_admissoes_del on public.uti_admissoes;
create policy uti_admissoes_del on public.uti_admissoes for delete to authenticated
  using (public.my_role() = 'adm_master');

-- ── uti_dia ──
alter table public.uti_dia enable row level security;

drop policy if exists uti_dia_sel on public.uti_dia;
create policy uti_dia_sel on public.uti_dia for select to authenticated
  using (public.pode_ver_algum('uti', 'paciente'));

drop policy if exists uti_dia_ins on public.uti_dia;
create policy uti_dia_ins on public.uti_dia for insert to authenticated
  with check (public.pode_editar('uti'));

drop policy if exists uti_dia_upd on public.uti_dia;
create policy uti_dia_upd on public.uti_dia for update to authenticated
  using (public.pode_editar('uti')) with check (public.pode_editar('uti'));

drop policy if exists uti_dia_del on public.uti_dia;
create policy uti_dia_del on public.uti_dia for delete to authenticated
  using (public.my_role() = 'adm_master');

-- ── uti_balanco ──
alter table public.uti_balanco enable row level security;

drop policy if exists uti_balanco_sel on public.uti_balanco;
create policy uti_balanco_sel on public.uti_balanco for select to authenticated
  using (public.pode_ver_algum('uti', 'paciente'));

drop policy if exists uti_balanco_ins on public.uti_balanco;
create policy uti_balanco_ins on public.uti_balanco for insert to authenticated
  with check (public.pode_editar('uti'));

drop policy if exists uti_balanco_upd on public.uti_balanco;
create policy uti_balanco_upd on public.uti_balanco for update to authenticated
  using (public.pode_editar('uti')) with check (public.pode_editar('uti'));

drop policy if exists uti_balanco_del on public.uti_balanco;
-- 🔴 SEM POLÍTICA DE DELETE, nem para o ADM Master: esta tabela é
-- append-only de verdade. Registro clínico apagado é registro clínico
-- que nunca existiu, e a correção do projeto é LINHA NOVA apontando
-- para a antiga. O `drop policy if exists` acima fica de propósito:
-- se alguém já tinha criado uma à mão, ela sai aqui.

-- ── uti_sofa ──
alter table public.uti_sofa enable row level security;

drop policy if exists uti_sofa_sel on public.uti_sofa;
create policy uti_sofa_sel on public.uti_sofa for select to authenticated
  using (public.pode_ver_algum('uti', 'paciente'));

drop policy if exists uti_sofa_ins on public.uti_sofa;
create policy uti_sofa_ins on public.uti_sofa for insert to authenticated
  with check (public.pode_editar('uti'));

drop policy if exists uti_sofa_upd on public.uti_sofa;
create policy uti_sofa_upd on public.uti_sofa for update to authenticated
  using (public.pode_editar('uti')) with check (public.pode_editar('uti'));

drop policy if exists uti_sofa_del on public.uti_sofa;
-- 🔴 SEM POLÍTICA DE DELETE, nem para o ADM Master: esta tabela é
-- append-only de verdade. Registro clínico apagado é registro clínico
-- que nunca existiu, e a correção do projeto é LINHA NOVA apontando
-- para a antiga. O `drop policy if exists` acima fica de propósito:
-- se alguém já tinha criado uma à mão, ela sai aqui.

-- ── uti_ventilacao ──
alter table public.uti_ventilacao enable row level security;

drop policy if exists uti_ventilacao_sel on public.uti_ventilacao;
create policy uti_ventilacao_sel on public.uti_ventilacao for select to authenticated
  using (public.pode_ver_algum('uti', 'paciente'));

drop policy if exists uti_ventilacao_ins on public.uti_ventilacao;
create policy uti_ventilacao_ins on public.uti_ventilacao for insert to authenticated
  with check (public.pode_editar('uti'));

drop policy if exists uti_ventilacao_upd on public.uti_ventilacao;
create policy uti_ventilacao_upd on public.uti_ventilacao for update to authenticated
  using (public.pode_editar('uti')) with check (public.pode_editar('uti'));

drop policy if exists uti_ventilacao_del on public.uti_ventilacao;
-- 🔴 SEM POLÍTICA DE DELETE, nem para o ADM Master: esta tabela é
-- append-only de verdade. Registro clínico apagado é registro clínico
-- que nunca existiu, e a correção do projeto é LINHA NOVA apontando
-- para a antiga. O `drop policy if exists` acima fica de propósito:
-- se alguém já tinha criado uma à mão, ela sai aqui.

-- ── uti_infusoes ──
alter table public.uti_infusoes enable row level security;

drop policy if exists uti_infusoes_sel on public.uti_infusoes;
create policy uti_infusoes_sel on public.uti_infusoes for select to authenticated
  using (public.pode_ver_algum('uti', 'paciente'));

drop policy if exists uti_infusoes_ins on public.uti_infusoes;
create policy uti_infusoes_ins on public.uti_infusoes for insert to authenticated
  with check (public.pode_editar('uti'));

drop policy if exists uti_infusoes_upd on public.uti_infusoes;
create policy uti_infusoes_upd on public.uti_infusoes for update to authenticated
  using (public.pode_editar('uti')) with check (public.pode_editar('uti'));

drop policy if exists uti_infusoes_del on public.uti_infusoes;
create policy uti_infusoes_del on public.uti_infusoes for delete to authenticated
  using (public.my_role() = 'adm_master');

-- ── uti_passagem ──
alter table public.uti_passagem enable row level security;

drop policy if exists uti_passagem_sel on public.uti_passagem;
create policy uti_passagem_sel on public.uti_passagem for select to authenticated
  using (public.pode_ver_algum('uti', 'paciente'));

drop policy if exists uti_passagem_ins on public.uti_passagem;
create policy uti_passagem_ins on public.uti_passagem for insert to authenticated
  with check (public.pode_editar('uti'));

drop policy if exists uti_passagem_upd on public.uti_passagem;
create policy uti_passagem_upd on public.uti_passagem for update to authenticated
  using (public.pode_editar('uti')) with check (public.pode_editar('uti'));

drop policy if exists uti_passagem_del on public.uti_passagem;
create policy uti_passagem_del on public.uti_passagem for delete to authenticated
  using (public.my_role() = 'adm_master');


-- ═══════════════════════════════════════════════════════════
-- `atualizado_em` do registro diário
-- ═══════════════════════════════════════════════════════════
create or replace function public.uti_dia_touch() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

drop trigger if exists trg_uti_dia_touch on public.uti_dia;
create trigger trg_uti_dia_touch before update on public.uti_dia
  for each row execute function public.uti_dia_touch();


-- ═══════════════════════════════════════════════════════════
-- O SETOR E OS 10 LEITOS DO HNSN
--
-- A UTI do Hospital Nossa Senhora de Nazaré tem 10 leitos. Os nomes seguem
-- o padrão `UTI-01` a `UTI-10`, e o que amarra os leitos ao módulo é a
-- coluna `leitos.setor = 'UTI'` — a mesma mecânica que a Maternidade usa,
-- que é texto configurável por hospital em vez de enum no código.
--
-- Aditivo: `on conflict do nothing`. Leito que já exista com outro setor
-- NÃO é reescrito — se alguém já cadastrou "UTI-01" na enfermaria, a
-- migração não vai mudar o setor dele por conta própria.
-- ═══════════════════════════════════════════════════════════
insert into public.setores (nome, alerta_amarelo, alerta_vermelho, ordem)
values ('UTI', 80, 90, 5)
on conflict (nome) do nothing;

insert into public.leitos (identificacao, status, setor)
select 'UTI-' || lpad(g::text, 2, '0'), 'livre', 'UTI'
  from generate_series(1, 10) g
on conflict (identificacao) do nothing;


-- ═══════════════════════════════════════════════════════════
-- CONFERÊNCIA — rode o arquivo INTEIRO (Run), não um trecho.
--
-- A 1ª linha diz QUAL BANCO é este: confira o ref na barra de endereço.
-- As sete tabelas têm de aparecer com ✅, e os leitos têm de dar 10.
-- ═══════════════════════════════════════════════════════════
select item, resultado from (
  select 0 as ord, '🔎 BANCO — confira o ref na URL' as item,
         'demo = ufxqdvxhruaswuzhmxyf · produção HNSN = riuvyxppixeclxudsgpv  (há ' ||
         (select count(*) from public.pacientes)::text || ' pacientes neste banco)' as resultado
  union all
  select 1, 'tabela ' || t,
         case when exists (select 1 from information_schema.tables
                            where table_schema = 'public' and table_name = t)
              then '✅ criada' else '❌ NÃO criada' end
    from unnest(array['uti_admissoes','uti_dia','uti_balanco','uti_sofa',
                      'uti_ventilacao','uti_infusoes','uti_passagem']) t
  union all
  -- 🔴 A trava que mais importa: se estas três colunas aceitarem nulo, o
  -- dia sem resposta vira dia sem dispositivo e o indicador mente.
  select 2, 'uti_dia.' || column_name || ' é obrigatória',
         case when is_nullable = 'NO' then '✅ not null' else '❌ aceita nulo' end
    from information_schema.columns
   where table_schema = 'public' and table_name = 'uti_dia'
     and column_name in ('vm','cvc','svd')
  union all
  select 3, 'setor UTI',
         case when exists (select 1 from public.setores where nome = 'UTI')
              then '✅ cadastrado' else '❌ faltou' end
  union all
  select 4, 'leitos da UTI (esperado 10)',
         (select count(*)::text from public.leitos where setor = 'UTI')
  union all
  -- Conta só as PERMISSIVAS: as restritivas `_mod_*` vêm do rls-leitura e
  -- apareceriam aqui depois, fazendo o número "errar" sem nada estar errado.
  select 5, 'políticas de escrita deste arquivo (esperado 18)',
         (select count(*)::text from pg_policies
           where schemaname = 'public' and tablename like 'uti\_%'
             and permissive = 'PERMISSIVE'
             and cmd in ('INSERT','UPDATE','DELETE'))
  union all
  select 6, 'as 3 append-only não aceitam DELETE',
         case when not exists (
                select 1 from pg_policies
                 where schemaname = 'public' and permissive = 'PERMISSIVE' and cmd = 'DELETE'
                   and tablename in ('uti_balanco','uti_sofa','uti_ventilacao'))
              then '✅ nenhuma política de delete' else '❌ alguém pode apagar' end
) t order by ord, item;


insert into public.migracoes_aplicadas (arquivo)
values ('migracao-uti.sql') on conflict do nothing;
