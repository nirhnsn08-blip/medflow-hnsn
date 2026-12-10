-- ═══════════════════════════════════════════════════════════
-- A UTI ENTRA NOS PERFIS — a porta do módulo de terapia intensiva
--
-- O QUE RESOLVE
-- O módulo `uti` nasce agora e não está em perfil nenhum. Como o app monta
-- o menu a partir de `perfis_permissoes` (do BANCO, não do código), sem
-- estas linhas a UTI fica invisível — inclusive para o ADM Master. É o
-- susto do NSP, da Maternidade e da Torre, pela quarta vez: módulo novo sem
-- grant é um item que some do menu de todo mundo.
--
-- ⚠️ POR QUE ESTE ARQUIVO EXISTE EM VEZ DE UMA LINHA NO SEED.
-- O seed `PERFIS_MODELO` recria as políticas `for all` que o
-- `migracao-rls-leitura.sql` desarma. Rodar o seed grande de novo para
-- acrescentar um grant reabriria a leitura de 120 tabelas. Grant de módulo
-- novo mora em migração AVULSA — foi a lição de 12/2026, com a Torre.
--
-- ── QUEM RECEBE ESCRITA ─────────────────────────────────────
--   • enfermeiro — é QUEM USA. O registro diário, o balanço por turno, os
--     bundles e as escalas saem da mão da enfermeira de plantão.
--   • tecnico_enfermagem — lança balanço e afere; sem escrita, o balanço
--     hídrico de uma UTI de 10 leitos dependeria de a enfermeira digitar
--     tudo, e é assim que o registro deixa de ser feito.
--   • medico — SOFA, ventilação, prescrição de infusão, decisão de extubar.
--   • fisioterapeuta — 🔴 É A AMPLIAÇÃO MAIS IMPORTANTE DESTE ARQUIVO. O
--     fisio tinha só `ps:leitura`, `leitos:leitura`, `nsp` e `paciente`.
--     Na UTI ele é quem ajusta ventilador, aplica o índice de Tobin, conduz
--     o teste de respiração espontânea e pontua a mobilidade (IMS) e a
--     força (MRC). Sem escrita, o parâmetro de ventilação seria transcrito
--     por outra pessoa a partir de um papel — e transcrição é onde o
--     volume corrente erra.
--   • ti — perfil `adm_master`; sem ele, o módulo some do menu do
--     administrador e ninguém consegue conceder para mais ninguém.
--   • provisorio — segura a equipe inteira hoje; sem ele, a UTI não
--     aparece para quem está usando o sistema neste momento.
--
-- ── QUEM RECEBE LEITURA ─────────────────────────────────────
--   • enfermeiro_scih — 🔴 NÃO É CORTESIA, É O DENOMINADOR. A densidade de
--     incidência de PAV, de IPCS e de ITU é "infecções ÷ dispositivo-dia ×
--     1.000". A CCIH conta as infecções; o dispositivo-dia mora na UTI. Sem
--     esta linha, o SCIH pediria o número por WhatsApp todo mês — que é
--     exatamente como ele é contado errado na maioria dos hospitais.
--   • farmaceutico — valida diluição e dose das infusões contínuas, e a UTI
--     é o setor que mais consome droga contínua do hospital.
--   • nutricionista — o "F" do FAST HUG é nutrição, e a dieta enteral é
--     entrada no balanço hídrico.
--   • diretor_tecnico — responde pela instituição (CFM 1.638/2002).
--
-- ── 🔴 QUEM FICOU DE FORA, E POR QUÊ ────────────────────────
-- **`gestao` NÃO recebe, de propósito**, pelo mesmo motivo da Torre: a
-- descrição do perfil promete "número agregado — não precisa de prontuário
-- individual", e a UTI mostra nome, prontuário, leito, dispositivo e dose.
-- Conceder aqui contrariaria em silêncio o recorte que o perfil promete.
--
-- **`nir` também não.** O NIR regula leito e precisa saber se a UTI tem
-- vaga — e isso ele já vê pelo Giro de Leitos, que mostra ocupação sem
-- mostrar ventilador e sedação. O que a UTI acrescenta é cuidado, não vaga.
--
-- Para conceder a qualquer um dos dois, é UMA LINHA: descomentar abaixo e
-- rodar de novo. A decisão fica registrada em vez de acontecer por descuido.
--
-- Aditiva e idempotente: `on conflict do nothing`. Pode rodar duas vezes.
-- Não altera quem já tem o módulo por exceção individual
-- (`usuarios_permissoes`).
-- ⚠️ RODAR NO DEMO PRIMEIRO, depois no HNSN.
-- ═══════════════════════════════════════════════════════════

insert into public.perfis_permissoes (perfil_chave, modulo, nivel) values
  -- Quem registra à beira do leito
  ('enfermeiro',         'uti', 'escrita'),
  ('tecnico_enfermagem', 'uti', 'escrita'),
  ('medico',             'uti', 'escrita'),
  ('fisioterapeuta',     'uti', 'escrita'),
  -- Quem precisa ler
  ('enfermeiro_scih',    'uti', 'leitura'),
  ('farmaceutico',       'uti', 'leitura'),
  ('nutricionista',      'uti', 'leitura'),
  ('diretor_tecnico',    'uti', 'leitura'),
  -- Sistema: sem estes dois, o módulo some do menu até do administrador
  ('ti',                 'uti', 'escrita'),
  ('provisorio',         'uti', 'escrita')
  -- Descomente para dar a UTI à Gestão (ver o cabeçalho antes):
  -- ,('gestao',            'uti', 'leitura')
  -- Descomente para dar a UTI ao NIR (ver o cabeçalho antes):
  -- ,('nir',               'uti', 'leitura')
on conflict (perfil_chave, modulo) do nothing;


-- ═══════════════════════════════════════════════════════════
-- CONFERÊNCIA — rode o arquivo INTEIRO (Run), não um trecho.
--
-- A 1ª linha diz QUAL BANCO é este. As dez seguintes têm de sair com
-- nível — se aparecer "❌ ficou de fora", o INSERT acima não rodou.
-- As linhas de `gestao` e `nir` saem "— fora por decisão", e é o esperado.
-- ═══════════════════════════════════════════════════════════
select item, resultado from (
  -- 🔴 O SQL NÃO SABE EM QUAL BANCO ESTÁ, E NÃO VAI FINGIR QUE SABE.
  -- Quem sabe é o ref do projeto, que está na barra de endereço.
  select 0 as ord, '🔎 BANCO — confira o ref na URL' as item,
         'demo = ufxqdvxhruaswuzhmxyf · produção HNSN = riuvyxppixeclxudsgpv  (há ' ||
         (select count(*) from public.pacientes)::text || ' pacientes neste banco)' as resultado
  union all
  select 1, 'perfil ' || pa.chave,
         case when pp.nivel is not null then '✅ ' || pp.nivel
              when pa.chave in ('gestao','nir') then '— fora por decisão (ver o cabeçalho)'
              else '❌ ficou de fora' end
    from public.perfis_acesso pa
    left join public.perfis_permissoes pp
      on pp.perfil_chave = pa.chave and pp.modulo = 'uti'
   where pa.chave in ('enfermeiro','tecnico_enfermagem','medico','fisioterapeuta',
                      'enfermeiro_scih','farmaceutico','nutricionista','diretor_tecnico',
                      'ti','provisorio','gestao','nir')
  union all
  select 2, 'perfis com acesso (esperado 10)',
         (select count(*)::text from public.perfis_permissoes where modulo = 'uti')
  union all
  -- A trava que importa de verdade: sem ESCRITA de quem registra, a tela
  -- abre e não grava — e o módulo parece quebrado em vez de sem permissão.
  select 3, 'quem pode ESCREVER (esperado 6)',
         (select count(*)::text from public.perfis_permissoes
           where modulo = 'uti' and nivel = 'escrita')
) t order by ord, item;


insert into public.migracoes_aplicadas (arquivo)
values ('migracao-perfis-uti.sql') on conflict do nothing;
