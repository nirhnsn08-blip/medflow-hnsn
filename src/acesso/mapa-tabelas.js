// ═══════════════════════════════════════════════════════════
// QUEM LÊ CADA TABELA — o mapa que fecha o RLS de leitura
//
// O QUE ISTO RESOLVE
// Até aqui, `src/acesso/modulos.js` decidia o que aparece na TELA, e as
// políticas de SELECT do banco eram todas `using (true)`: qualquer usuário
// logado alcançava qualquer tabela pela API REST, inclusive um
// `visualizador` e inclusive a tabela `pacientes` — nome completo, CPF,
// nome da mãe e endereço. Esconder o menu organizava o trabalho; não era
// barreira.
//
// Este arquivo é a fonte única de qual MÓDULO pode LER cada TABELA. O
// gerador `supabase/gerar-rls.mjs` transforma isto em política de banco, e
// `mapa-tabelas.test.js` confere que nenhuma tabela ficou de fora.
//
// COMO LER UMA LINHA
//   "pep_evolucoes": ["paciente"]
//     → só quem tem o módulo Paciente 360 em leitura ou escrita lê a
//       tabela. Para os outros o PostgREST devolve 200 com lista VAZIA
//       (não devolve erro — ver a armadilha no fim deste comentário).
//
// POR QUE UMA LISTA, E NÃO UM DONO SÓ
// Tela não respeita fronteira de módulo, e não deveria: o Giro de Leitos
// monta o mapa de risco lendo as escalas de enfermagem; o Paciente 360 lê
// o PS, o leito, a SCIH e o PEP na mesma consulta. Um dono único por tabela
// obrigaria a inventar acesso ou a quebrar tela. A lista diz a verdade:
// "estas telas legitimamente leem isto".
//
// A REGRA QUE GUIA A CLASSIFICAÇÃO
//   • Tem dado de paciente identificável (prontuário, iniciais, CPF, CID)?
//     → lista fechada, a menor possível.
//   • É catálogo, referência ou configuração, SEM dado de paciente?
//     → TODOS. Negar não protege ninguém e quebra tela alheia: o motor de
//       alertas clínicos precisa de `farm_medicamentos` no PS e no PEP, a
//       Recepção precisa de `at_dominios`, todo mundo precisa de `setores`.
//       TODOS aqui é uma DECISÃO declarada, não um `using (true)` esquecido.
//
// ⚠️ O QUE ESTE MAPA NÃO FAZ
//   1. Não filtra LINHA. Quem alcança `pacientes` alcança todos os
//      pacientes — não existe "só os do meu setor". Isso é uma fase
//      seguinte, e depende de lotação confiável em `profiles.setor`.
//   2. Não mexe em ESCRITA. As políticas de insert/update/delete continuam
//      decidindo por `role` (adm_master/adm_silver), não por módulo.
//   3. RLS bloqueando leitura devolve **200 com lista vazia**, não erro.
//      Uma tela sem acesso mostra ZERO, não "sem permissão". Onde isso
//      possa ser lido como número real (indicador, painel), a tela precisa
//      conferir a permissão e escrever "sem acesso" — ver a nota sobre a
//      Visão Geral em docs/CONTEXTO.md.
// ═══════════════════════════════════════════════════════════

/** Qualquer usuário autenticado lê. Só para tabela SEM dado de paciente. */
export const TODOS = "*";

/** A própria linha do usuário (`user_id = auth.uid()`). */
export const PROPRIO = "@proprio";

/**
 * tabela → módulos que podem LER.
 *
 * Em ordem alfabética, a mesma de `supabase/auditoria-banco.sql`, para
 * conferir os dois lado a lado sem procurar.
 */
export const MAPA_TABELAS = {
  // ── Atendimento: agenda, conta e responsável ──────────────
  ag_agendamentos:          ["atendimento"],
  ag_bloqueios:             ["atendimento"],
  ag_grades:                ["atendimento"],
  // 🔴 AS CINCO DO FATURAMENTO saíram de "atendimento" em 03/09/2026, e não
  // foi arrumação: o perfil Faturamento tem `atendimento: leitura` e
  // `faturamento: escrita`, e enquanto estas tabelas exigiam ESCRITA EM
  // ATENDIMENTO o analista não conseguia gravar conta, glosa, preço nem
  // repasse — o módulo inteiro era só-leitura para quem trabalha nele.
  // A separação conserta isso e, de quebra, torna o Faturamento vendável à
  // parte do Atendimento. Ver `migracao-faturamento-modulo.sql`.
  at_conta_itens:           ["faturamento"],
  at_contas:                ["faturamento"],
  // A correção de desfecho é do ATENDIMENTO (quem registrou o episódio é
  // quem corrige), não do faturamento — embora o faturamento seja quem mais
  // sente o erro. Ver migracao-correcao-desfecho.sql.
  at_desfecho_correcoes:    ["ps", "atendimento", "ambulatorio"],
  // A glosa recebida carrega prontuário e valor da conta de um paciente.
  at_glosas:                ["faturamento"],
  // O repasse aponta para a conta de um paciente e diz quanto foi pago por ela.
  at_repasses:              ["faturamento"],
  // 🔴 A guia TISS carrega a carteira do beneficiário e o que foi cobrado
  // dele na operadora. É do Faturamento, e só.
  tiss_guias:               ["faturamento"],
  // Preco por convenio. NAO tem paciente, mas e informacao comercial —
  // quem nao fatura nao precisa da tabela de precos da operadora.
  at_precos:                ["faturamento"],
  // Guarda CPF e documento judicial do curador/responsável. O prontuário
  // precisa saber quem consente e quem recebe a alta.
  at_responsaveis:          ["atendimento", "paciente"],

  // ── Catálogos do Atendimento (sem paciente) ───────────────
  at_convenios:             [TODOS],
  at_dominios:              [TODOS],
  at_planos:                [TODOS],
  at_procedimentos:         [TODOS],

  // ── SIGTAP: tabela de procedimentos do SUS (Fase 4 — faturamento) ──
  // Referência oficial, sem dado de paciente. Todo mundo lê: a conta e a
  // glosa rodam dentro do Atendimento, do PS e do prontuário.
  sigtap_procedimentos:     [TODOS],

  // ── Registro de migrações: o que já rodou NESTE banco ─────
  // Nome de arquivo, data e quem rodou. Nenhum dado de paciente, e a
  // pergunta que ela responde ("o banco está em dia?") é de quem opera o
  // sistema, não de um módulo. Esconder não protegeria ninguém e faria a
  // conferência depender de quem tem qual perfil.
  migracoes_aplicadas:      [TODOS],

  // ── Produção ambulatorial: contagem por dia/especialidade ──
  // Números agregados, ninguém identificável. É a fonte da Visão Geral.
  atendimentos:             ["overview", "atendimento", "ambulatorio", "print"],

  // ── Trilhas ───────────────────────────────────────────────
  // Quem é auditado não administra a própria trilha (REQUISITOS-PEP A-03).
  auditoria:                ["auditoria"],
  pep_acessos:              ["auditoria"],

  // ── Bloco cirúrgico ───────────────────────────────────────
  cc_checklist:             ["bloco"],
  cc_anestesia:             ["bloco"],
  cc_descricao:             ["bloco"],
  cc_rpa_aldrete:           ["bloco"],
  cc_equipe:                ["bloco"],
  // Suprimentos LÊ para conduzir recall de lote; a escrita fica no bloco.
  cc_opme:                  ["bloco", "suprimentos"],
  cc_cirurgias:             ["bloco"],
  cc_salas:                 [TODOS],

  // ── Referência clínica ────────────────────────────────────
  cid_referencia:           [TODOS],
  enf_escala_faixas:        [TODOS],
  enf_sae_catalogo:         [TODOS],
  nsp_meta_faixas:          [TODOS],
  nsp_protocolos:           [TODOS],
  ps_faixas_obstetricas:    [TODOS],
  ps_faixas_pediatricas:    [TODOS],
  ps_protocolos:            [TODOS],
  scih_germes:              [TODOS],
  setores:                  [TODOS],

  // ── Enfermagem: escalas, LPP e SAE ────────────────────────
  // O Giro de Leitos monta mapa de risco e fila de checagem a partir
  // destas tabelas; o NSP conta a LPP adquirida na unidade.
  enf_escalas:              ["paciente", "leitos"],
  enf_lesao_pressao:        ["paciente", "leitos", "nsp"],
  enf_sae_checagem:         ["paciente", "leitos"],
  enf_sae_prescricao_itens: ["paciente", "leitos"],
  enf_sae_prescricoes:      ["paciente", "leitos"],
  enf_sae_diagnosticos:     ["paciente"],
  enf_sae_historico:        ["paciente"],

  // ── Farmácia ──────────────────────────────────────────────
  // O motor de alertas roda dentro do PS e do PEP: sem estas três, o
  // médico prescreve sem checagem de interação, dose e Beers.
  farm_incompat_y:          [TODOS],
  farm_interacoes:          [TODOS],
  farm_medicamentos:        [TODOS],
  farm_intervencoes:        ["farmacia"],
  // Avaliação farmacêutica da prescrição da internação (append-only). Quem
  // prescreve LÊ — ver LEITURA_EXTRA —, mas só a farmácia grava.
  farm_validacoes:          ["farmacia"],
  // Contagem cega do estoque. Não carrega paciente — é saldo, como
  // `sup_inventarios`, e por isso não entra em SENSIVEIS.
  farm_inventarios:         ["farmacia"],
  farm_lotes:               ["farmacia"],
  farm_nao_padronizados:    ["farmacia"],
  farm_preparo:             ["farmacia", "ps"],
  // O livro de controlados (Portaria 344/98) é uma leitura destes
  // movimentos; a dispensação aparece no PS.
  farm_movimentos:          ["farmacia", "controlados", "ps"],

  // ── Leitos ────────────────────────────────────────────────
  // `leitos` carrega prontuário, iniciais e CID do internado; a SCIH mexe
  // no isolamento do leito.
  leitos:                   ["leitos", "paciente", "scih"],
  leitos_saidas:            ["leitos", "paciente"],
  // Só leito e horários — nenhum paciente. É indicador de giro.
  leitos_turnover:          ["leitos", "overview", "print"],

  // ── Segurança do paciente ─────────────────────────────────
  nsp_acoes:                ["nsp"],
  // Capacitação da equipe e comunicados de segurança — cultura de segurança,
  // sem dado de paciente. Ficam no módulo NSP (do PR #67 da Laura).
  nsp_capacitacoes:         ["nsp"],
  nsp_comunicados:          ["nsp"],
  nsp_incidente_eventos:    ["nsp"],
  nsp_incidentes:           ["nsp"],
  nsp_meta_medicoes:        ["nsp"],
  nsp_rca:                  ["nsp"],

  // ── Identificação do paciente ─────────────────────────────
  // A tabela mais sensível do sistema: nome completo, CPF, CNS, nome da
  // mãe, endereço. Recepção e as três telas que atendem gente.
  pacientes:                ["atendimento", "ambulatorio", "ps", "paciente"],

  // ── Prontuário eletrônico ─────────────────────────────────
  pep_administracoes:       ["paciente"],
  pep_alergias:             ["paciente"],
  pep_anamneses:            ["paciente"],
  pep_anotacoes_enfermagem: ["paciente"],
  pep_aprazamentos:         ["paciente"],
  pep_condicoes:            ["paciente"],
  pep_episodios:            ["paciente"],
  pep_evolucoes:            ["paciente"],
  pep_medicamentos_uso:     ["paciente"],
  pep_prescricao_eventos:   ["paciente"],
  pep_prescricao_itens:     ["paciente"],
  // 🔴 SÓ O AUTOR. A prescrição "sem liberar" é do médico que a escreve:
  // nem o colega do plantão, nem a farmácia, nem a enfermagem a veem — o que
  // ninguém liberou não é prescrição. Ver migracao-pep-prescricao-rascunho.sql.
  pep_prescricao_rascunhos: [PROPRIO],
  pep_prescricoes:          ["paciente"],
  pep_reconciliacao_itens:  ["paciente"],
  pep_reconciliacoes:       ["paciente"],
  pep_sinais_vitais:        ["paciente"],
  pep_sumarios_alta:        ["paciente"],

  // ── Acesso: o app precisa disto para montar o próprio menu ─
  // Nome, cargo e conselho da equipe — não é dado de paciente, e a tela
  // atribui cada registro ao autor ("prescrito por…").
  perfis_acesso:            [TODOS],
  perfis_permissoes:        [TODOS],
  profiles:                 [TODOS],
  // Exceção individual: a pessoa lê a DELA (o app resolve a própria
  // permissão no boot); a lista inteira é do módulo de Usuários.
  usuarios_permissoes:      ["users", PROPRIO],

  // ── Protocolos clínicos gerenciados (PR #67 da Laura) ─────
  // O catálogo do protocolo e a configuração por setor são referência, sem
  // paciente. A ATIVAÇÃO e o bundle executado são de um paciente concreto
  // (prontuário, episódio, valores clínicos) — e a ativação aparece no PS e
  // no prontuário, não só no módulo de Protocolos.
  prot_catalogo:            [TODOS],
  prot_setor:               [TODOS],
  prot_ativacoes:           ["protocolos", "ps", "paciente"],
  prot_bundle_itens:        ["protocolos", "ps", "paciente"],

  // ── Pronto-socorro ────────────────────────────────────────
  // O ciclo do atendimento é o mesmo objeto da Recepção e do Ambulatório
  // — ver src/atendimento/ciclo.js.
  ps_atendimentos:          ["ps", "atendimento", "ambulatorio", "paciente"],
  // O faturamento lê a medicação administrada para montar a conta do
  // episódio — o que foi de fato dado é item cobrável da AIH. É a base
  // clínica da CONTA, não a narrativa do prontuário: a evolução, a anamnese
  // e a prescrição detalhada seguem fora do alcance do faturamento (módulo
  // Paciente). Bilha o realizado, não o clínico.
  ps_administracoes:        ["ps", "paciente", "faturamento"],
  ps_sinais:                ["ps", "paciente"],
  ps_salas:                 ["ps"],
  // A farmácia lê a prescrição do PS para preparar e dispensar.
  ps_prescricao_itens:      ["ps", "paciente", "farmacia"],
  ps_registros:             ["ps", "paciente", "farmacia"],

  // ── Exames (SADT) ─────────────────────────────────────────
  // O pedido e o resultado são prontuário: quem cuida do paciente lê.
  // O exame é pedido no PS, no ambulatório e na internação — e lido
  // sobretudo por quem NÃO pediu, que é o plantão seguinte.
  sadt_pedidos:             ["ps", "paciente", "ambulatorio"],
  sadt_itens:               ["ps", "paciente", "ambulatorio"],
  sadt_resultados:          ["ps", "paciente", "ambulatorio"],
  // 🔴 O catálogo e os ANALITOS são referência sem dado de paciente — e
  // o analito precisa ser legível por quem lê o resultado, porque é dele
  // que vêm a unidade e a faixa. Catálogo escondido faria o laudo
  // aparecer sem referência, que é o estado de onde saímos.
  sadt_catalogo:            [TODOS],
  sadt_analitos:            [TODOS],

  // Fila de internação: nasce no PS, é trabalhada pelo NIR no Giro.
  solicitacoes:             ["ps", "leitos"],

  // ── Maternidade (Fase 0 — fundação) ───────────────────────
  // O episódio obstétrico e a admissão são parte do prontuário da gestante:
  // quem tem o Paciente 360 lê. Quando a Fase 1 criar o módulo `maternidade`
  // próprio, ele entra nesta lista (sem tirar o `paciente`).
  // 🔴 O MÓDULO NÃO LIA AS PRÓPRIAS TABELAS (20/10/2026). Estas seis
  // estavam só com `paciente`, então a tela da Maternidade — que é quem
  // registra parto, trabalho de parto e alojamento conjunto — recebia
  // lista vazia de quem não tivesse também o Paciente 360. Vivo hoje para
  // o perfil `gestao`. Não é escolha de desenho, é falta: a casa que
  // produz o dado tem de conseguir lê-lo.
  mat_episodios:            ["paciente", "maternidade"],
  mat_admissoes:            ["paciente", "maternidade"],
  mat_trabalho_parto:       ["paciente", "maternidade"],
  mat_partos:               ["paciente", "maternidade"],
  mat_recem_nascidos:       ["paciente", "maternidade"],
  mat_alojamento:           ["paciente", "maternidade"],

  // ── Terapia intensiva (12/2026) ───────────────────────────
  // Nasce com o módulo PRÓPRIO na lista desde o primeiro dia — é a lição
  // que a Maternidade pagou em 20/10/2026, quando as seis tabelas dela
  // ficaram só com `paciente` e a tela que PRODUZ o dado vinha vazia.
  //
  // 🔴 E O `scih` ENTRA EM DUAS DELAS, DE PROPÓSITO. A densidade de
  // incidência de PAV, de IPCS e de ITU é "infecções ÷ dispositivo-dia ×
  // 1.000". A CCIH é quem conta as infecções (o numerador) e é quem
  // responde pelo indicador — mas o DENOMINADOR mora aqui, em
  // `uti_admissoes` (paciente-dia) e `uti_dia` (dispositivo-dia). Sem
  // estas duas linhas, o SCIH teria de pedir o número para a UTI por
  // WhatsApp todo mês, que é exatamente como ele é contado errado hoje na
  // maioria dos hospitais.
  uti_admissoes:            ["paciente", "uti", "scih"],
  uti_dia:                  ["paciente", "uti", "scih"],
  uti_balanco:              ["paciente", "uti"],
  uti_sofa:                 ["paciente", "uti"],
  uti_ventilacao:           ["paciente", "uti"],
  // A farmácia lê as infusões porque é ela quem valida diluição e dose —
  // a UTI é o setor que mais consome droga em infusão contínua.
  uti_infusoes:             ["paciente", "uti", "farmacia"],
  uti_passagem:             ["paciente", "uti"],

  // ── SCIH ──────────────────────────────────────────────────
  scih_casos:               ["scih", "paciente"],
  // Indicadores mensais agregados — sem paciente.
  scih_indicadores:         ["scih", "overview", "print"],

  // ── Estoque e compras ─────────────────────────────────────
  sup_cotacoes:             ["suprimentos"],
  sup_inventarios:          ["suprimentos"],
  sup_lotes:                ["suprimentos"],
  sup_pedidos:              ["suprimentos"],
  // Parâmetros do módulo (hoje só a alçada de aprovação). Leitura para quem
  // alcança Suprimentos ou Farmácia — a tela de aprovação precisa saber o
  // limite para EXPLICAR a recusa. A escrita é restrita a adm_master por
  // política própria: quem opera a compra não define o próprio teto.
  sup_parametros:           ["suprimentos", "farmacia"],
  sup_requisicoes:          ["suprimentos"],
  // A farmácia consome o mesmo catálogo de itens e custos.
  sup_fornecedores:         ["suprimentos", "farmacia"],
  sup_itens:                ["suprimentos", "farmacia"],
  sup_movimentos:           ["suprimentos", "farmacia"],
};

/**
 * Tabelas que carregam dado de paciente identificável ou rastreável.
 *
 * Serve de trava no teste: nenhuma delas pode ser marcada TODOS, nem hoje
 * nem por descuido de quem acrescentar tabela depois. É a lista que a
 * COFEN 754/2024 art. 6º e a LGPD art. 46 mandam separar do administrativo.
 */
/**
 * Tabelas cuja ESCRITA continua aberta a qualquer autenticado, mesmo depois
 * de a escrita passar a ser por módulo.
 *
 * 🔴 Não é descuido — é o oposto. Estas são tabelas de REGISTRO: uma linha
 * entra nelas toda vez que alguém age, e quem age não é necessariamente
 * quem tem permissão de administrar aquele módulo.
 *
 *  • `auditoria` — a trilha grava a ação de QUALQUER pessoa. Exigir
 *    `pode_editar('auditoria')` faria só o auditor conseguir registrar,
 *    ou seja, a trilha pararia de registrar justamente as ações que
 *    interessa auditar.
 *  • `pep_acessos` — registra cada abertura de prontuário (LGPD). Toda
 *    pessoa que abre um prontuário precisa conseguir gravar a linha; se
 *    não conseguir, o acesso acontece sem rastro.
 *
 * As duas são de LEITURA restrita (módulo `auditoria`) e ESCRITA aberta —
 * e continuam sem UPDATE nem DELETE, o que as mantém imutáveis.
 *
 * Antes de acrescentar algo aqui, a pergunta é: "quem grava nesta tabela é
 * quem administra o módulo, ou é qualquer pessoa que trabalha?" Só o
 * segundo caso entra.
 */
export const ESCRITA_ABERTA = new Set([
  "auditoria",
  "pep_acessos",
]);

export const SENSIVEIS = new Set([
  "ag_agendamentos", "at_conta_itens", "at_contas", "at_desfecho_correcoes",
  "at_glosas", "at_repasses",
  "tiss_guias",
  "at_responsaveis",
  "auditoria", "cc_anestesia", "cc_checklist", "cc_cirurgias", "cc_descricao",
  "cc_equipe", "cc_opme", "cc_rpa_aldrete",
  "enf_escalas", "enf_lesao_pressao", "enf_sae_checagem",
  "enf_sae_diagnosticos", "enf_sae_historico",
  "enf_sae_prescricao_itens", "enf_sae_prescricoes",
  "farm_intervencoes", "farm_movimentos", "farm_nao_padronizados", "farm_preparo",
  "farm_validacoes",
  "leitos", "leitos_saidas",
  "mat_admissoes", "mat_alojamento", "mat_episodios", "mat_partos", "mat_recem_nascidos",
  "mat_trabalho_parto",
  // Terapia intensiva: as sete são prontuário. `uti_dia` parece checklist
  // administrativo e não é — ele diz que o paciente está no ventilador, com
  // cateter central e com sonda vesical, que é informação clínica
  // identificável tanto quanto um diagnóstico.
  "uti_admissoes", "uti_balanco", "uti_dia", "uti_infusoes", "uti_passagem",
  "uti_sofa", "uti_ventilacao",
  "nsp_acoes", "nsp_incidente_eventos", "nsp_incidentes", "nsp_rca",
  "pacientes",
  "pep_acessos", "pep_administracoes", "pep_alergias", "pep_anamneses",
  "pep_anotacoes_enfermagem", "pep_aprazamentos", "pep_condicoes",
  "pep_episodios", "pep_evolucoes", "pep_medicamentos_uso",
  "pep_prescricao_eventos", "pep_prescricao_itens", "pep_prescricao_rascunhos", "pep_prescricoes",
  "pep_reconciliacao_itens", "pep_reconciliacoes", "pep_sinais_vitais",
  "pep_sumarios_alta",
  "prot_ativacoes", "prot_bundle_itens",
  "ps_administracoes", "ps_atendimentos", "ps_prescricao_itens",
  "ps_registros", "ps_salas", "ps_sinais",
  "sadt_itens", "sadt_pedidos", "sadt_resultados",
  "scih_casos", "solicitacoes",
]);

/**
 * Módulos que LEEM uma tabela sem ganhar ESCRITA nela.
 *
 * 🔴 POR QUE ISTO NÃO ENTROU NA LISTA DE CIMA
 * A lista de `MAPA_TABELAS` decide as duas coisas: quem lê e — pelo
 * gerador (`condicaoDeEscrita`) — quem grava. Pôr `farmacia` em
 * `pep_prescricoes` ali daria ao auxiliar de farmácia permissão de INSERIR
 * prescrição médica pela API. Aqui a leitura se amplia e a escrita fica onde
 * estava.
 *
 * A FARMÁCIA E A INTERNAÇÃO (17/09/2026)
 * Até esta data a farmácia só enxergava o pronto-socorro: a prescrição da
 * internação não chegava à fila, e o paciente internado era dispensado pela
 * "dispensação avulsa", digitando iniciais à mão. O farmacêutico tem
 * `paciente: leitura` e já alcançava estas tabelas; quem não alcançava era
 * o AUXILIAR, que é quem separa. Sem ler a prescrição ele não dispensa, e
 * sem ler `pep_alergias` a tela dele recebia lista vazia — que o RLS não
 * distingue de "sem alergia" (ver o ⚠️ 3 no topo deste arquivo).
 *
 * O resto do prontuário (evolução, sinais, condições, administrações) NÃO
 * entra: a análise clínica completa é do farmacêutico, que já tem acesso.
 */
export const LEITURA_EXTRA = {
  pep_episodios:          ["farmacia", "leitos"],  // leito, setor e iniciais da fila
  pep_prescricoes:        ["farmacia"],   // vigência, substituição, prescritor
  pep_prescricao_itens:   ["farmacia"],   // o que dispensar
  pep_prescricao_eventos: ["farmacia"],   // item suspenso não se dispensa
  pep_alergias:           ["farmacia", "ps"],  // a mesma lista que imprime a pulseira
  farm_validacoes:        ["paciente"],   // o prescritor vê a avaliação da farmácia

  // 🔴 ANTECEDENTE CIRÚRGICO É DADO DE ANAMNESE (10/2026).
  //
  // O médico que atende o paciente seis meses depois precisa saber que ele
  // foi operado: é risco anestésico, é aderência, é diagnóstico diferencial.
  // Até aqui `cc_cirurgias` era gated só por `bloco`, então o Paciente 360
  // de quem não trabalha no centro cirúrgico recebia lista vazia — e lista
  // vazia na tela é "nunca operou", que é omissão de informação
  // assistencial. O prontuário é legalmente ÚNICO (CFM 1.638/2002), não um
  // por módulo.
  //
  // Leitura, não escrita: quem edita cadastro de paciente não agenda
  // cirurgia nem registra equipe. A escrita fica onde estava, no `bloco`.
  // ⚠️ SÓ `paciente`. A regra que me contive de quebrar: amplia-se a
  // leitura onde uma TELA de fato lê. Hoje só o Paciente 360 lê cirurgia;
  // dar `ps` e `leitos` "por utilidade" ampliaria alcance a dado cirúrgico
  // sem nenhuma tela do outro lado — e alcance que ninguém usa é só risco.
  // 🔴 E `faturamento` desde 20/10/2026 — ver o bloco no fim do arquivo:
  // a conta SUS cobra o procedimento REALIZADO, que mora na descrição e
  // sobrepõe o do agendamento. Sem isto, o faturista fechava a conta sem
  // o item mais caro dela, e sem nenhum aviso.
  // 🔴 E `executivo` desde 12/2026 — ver o bloco da Torre no fim desta lista.
  cc_cirurgias:           ["paciente", "faturamento", "executivo"],
  cc_equipe:              ["paciente", "faturamento"],   // a AIH exige quem executou
  cc_descricao:           ["paciente", "faturamento"],   // a descrição cirúrgica É prontuário
  // 🔴 Via aérea difícil é dado da PESSOA, não do episódio: precede toda
  // anestesia futura dela. E a ficha de recuperação fecha o trio da
  // CFM 1.638/2002 — o prontuário é único.
  cc_anestesia:           ["paciente"],
  cc_rpa_aldrete:         ["paciente"],
  // Implante é dado vitalício da pessoa: compatibilidade com ressonância,
  // cirurgia de revisão, e o telefonema do recall.
  cc_opme:                ["paciente"],

  // ═══════════════════════════════════════════════════════════
  // 🔴 TELA QUE LÊ E NÃO PODE LER — 17 PARES (20/10/2026)
  //
  // A catraca `leitura-por-modulo` mediu: 26 pares em que o módulo que
  // abre a tela NÃO está entre os leitores da tabela que ela lê. Treze
  // deles atingem perfil que EXISTE hoje. E a recusa não aparece: o
  // PostgREST devolve `[]` com 200, e lista vazia numa tela lê-se "não
  // há nada".
  //
  // ⚠️ A REGRA CONTINUA SENDO A DE CIMA — amplia-se onde uma TELA DE FATO
  // LÊ, nunca "por utilidade". Cada linha abaixo tem a função de quem lê;
  // onde eu não soube justificar pela função, NÃO ampliei (ver o que
  // ficou de fora, no fim do bloco).
  // ═══════════════════════════════════════════════════════════

  // ── FATURAMENTO ────────────────────────────────────────────
  // 🔴 Atinge `recepcao` E O PRÓPRIO PERFIL `faturamento`, hoje.
  //
  // A conta SUS cobra o procedimento REALIZADO, e ele mora na descrição
  // cirúrgica (`codigoParaFaturar`: o código da descrição sobrepõe o do
  // agendamento). Sem leitura, o faturista fecha a conta sem o item mais
  // caro dela — e o aviso que existe para isso não dispara, porque ele
  // foi feito para a rede cair e a RLS não cai: devolve vazio com 200.
  //
  // A equipe entra porque a AIH exige o profissional que executou.
  //
  // ⚠️ DÍVIDA ASSUMIDA: `cc_descricao` guarda o laudo inteiro (achados,
  // intercorrências, narrativa) e a conta usa TRÊS campos —
  // `procedimento_cod`, `procedimento_realizado`, `conversao`. O mínimo
  // necessário seria uma view com essas colunas. Não é o que faço aqui
  // porque o projeto não tem NENHUMA view, e as três catracas (RLS,
  // escrita, leitura) pressupõem tabela — a primeira view entraria cega
  // para todas elas. Fica anotado como desenho melhor, não como pendência
  // de permissão.
  //
  // (As três linhas de `cc_*` ficam lá em cima, junto do antecedente
  // cirúrgico: chave repetida neste objeto sobrescreveria em silêncio.)

  // ── FARMÁCIA ───────────────────────────────────────────────
  // A dispensação do PS acontece contra o atendimento, não a internação —
  // é o equivalente de `pep_episodios`, que a farmácia já lê.
  //
  // 🔒 `pacientes` NÃO ENTRA AQUI, e isso é decisão, não esquecimento.
  // Está mais abaixo, no bloco do que ficou de fora.
  // (`ps_atendimentos` ficou numa linha só, lá embaixo, com a maternidade
  // junto: chave repetida neste objeto sobrescreve em silêncio.)

  // ── PRONTO-SOCORRO ─────────────────────────────────────────
  // 🔴 Atinge `tecnico_enfermagem`, `fisioterapeuta`, `nir`, `recepcao`.
  // A intervenção do farmacêutico (trocar dose, suspender, alertar
  // interação) só vale se CHEGA a quem prescreveu e a quem administra.
  farm_intervencoes:      ["ps"],
  // 🔴 ALERGIA — E ESTE É O MAIS GRAVE DE TODOS (20/10/2026).
  //
  // Vivo para `nir` e `recepcao`. O projeto construiu `alergiasIncertas`
  // exatamente para que leitura falha NÃO vire "sem alergia" — está no
  // cabeçalho de `clinico/contexto.js`: "silêncio é indistinguível de sem
  // alergia (…) uma queda de rede silenciaria justamente a conferência
  // que mata quando falha".
  //
  // ⚠️ MAS A GUARDA NÃO ALCANÇA A RLS. Rede caindo devolve erro; política
  // ausente devolve `[]` com 200. `naoDeuParaLer` é falso, o alerta de
  // "alergias não conferidas" não sai, e o motor segue como se o paciente
  // não tivesse nenhuma. É a terceira vez nesta frente que uma guarda
  // feita para a rede é derrotada pela permissão — foi o que mais me
  // ensinou aqui.
  // A tela do PS mostra saldo para dispensar na própria unidade.
  farm_lotes:             ["suprimentos", "ps", "executivo"],
  // O PS decide internação olhando leito livre; sem isso a tela mostra
  // "nenhum leito" e a decisão sai pelo telefone, fora do registro.
  leitos:                 ["ps", "faturamento", "overview", "atendimento", "maternidade", "executivo"],
  leitos_saidas:          ["ps", "faturamento", "overview", "atendimento", "executivo"],
  // A Maternidade acompanha a gestante que chegou pelo PS.
  ps_atendimentos:        ["farmacia", "faturamento", "maternidade", "executivo"],

  // ── GIRO DE LEITOS ─────────────────────────────────────────
  // 🔴 Atinge `nir`, `recepcao`, `faturamento`. Quem gere leito trabalha
  // sobre o episódio: é ele que diz quem ocupa e desde quando.

  // ── BLOCO CIRÚRGICO ────────────────────────────────────────
  // 🔴 Atinge `nir`. OPME e material da sala saem do catálogo de itens.
  sup_itens:              ["bloco", "executivo"],

  // ── CENTRO DE MONITORAMENTO ────────────────────────────────
  // 🔴 Atinge `matriz`. É o painel de visão geral — `leitos` e
  // `leitos_saidas` já subiram acima; falta a fila de solicitação.
  solicitacoes:           ["overview"],

  // ── ESTOQUE & COMPRAS ──────────────────────────────────────
  // (`farm_lotes` subiu para o bloco do PS: lote é saldo, e o almoxarifado
  // precisa dele para comprar — a lista está lá, com `suprimentos`.)

  // ── A ANÁLISE CLÍNICA DA FARMÁCIA ──────────────────────────
  // 🔴 Vivo para `aux_farmacia` e `gestao`. O farmacêutico clínico avalia
  // a prescrição contra as CONDIÇÕES do paciente (função renal, gestação,
  // alergia) e contra o que de fato FOI ADMINISTRADO. Sem essas duas
  // leituras a análise roda sobre metade do quadro e não diz que está
  // incompleta — devolve vazio com sucesso.
  pep_condicoes:          ["farmacia"],
  pep_administracoes:     ["farmacia"],
  ps_administracoes:      ["farmacia"],

  // ── MATERNIDADE E RECEPÇÃO: operacional ────────────────────
  // Leito e atendimento são o chão de onde as duas telas partem. As
  // tabelas próprias da Maternidade foram para o MAPA, não aqui: lá o
  // módulo também ESCREVE, e é ele que produz o dado.
  tiss_guias:             ["atendimento"],   // a guia é emitida na aba do Atendimento

  // ── TORRE DE COMANDO: o painel passa a ler em nome próprio ─
  //
  // 🔴 ATÉ 12/2026 A TORRE LIA DE CARONA. Ela não era leitora de tabela
  // nenhuma. Abria mesmo assim porque todo perfil que recebe `executivo`
  // (`diretor_tecnico`, `ti`, `provisorio`) também carrega leitos, bloco,
  // PS, atendimento, farmácia e suprimentos — e lia por esses. Funcionava,
  // e por isso ninguém viu.
  //
  // O dia em que quebraria é previsível: um perfil de DIRETORIA com a Torre
  // e nada mais, que é a coisa natural de criar para quem não deve ver
  // prontuário. Esse perfil abriria o painel cego nas nove tabelas — e a
  // tela diria "não consegui ler" em vez de mostrar zero, porque foi feita
  // para isso. Honesto, e inútil.
  //
  // ⚠️ ISTO NÃO AMPLIA O ALCANCE DE NINGUÉM que já abre a Torre hoje: os
  // três perfis que a têm já liam as onze por outros módulos. O que muda é
  // que o painel deixa de depender de coincidência.
  //
  // 🔴 `cc_cirurgias` e `ag_agendamentos` carregam prontuário e iniciais, e
  // isso é deliberado, não descuido: o cartão de cancelamento reincidente
  // NOMEIA quem foi desmarcado duas vezes. Número agregado de cancelamento
  // não deixa ninguém agir — é sobre nomes que a direção cobra o bloco. Por
  // isso o módulo é `clinico: true` no catálogo, e por isso o `gestao`
  // continua de fora dele (ver `migracao-perfis-executivo.sql`).
  //
  // `setores` e `farm_medicamentos` não aparecem aqui: são catálogo aberto.
  ag_grades:              ["executivo"],   // a vaga ofertada — denominador da agenda
  ag_agendamentos:        ["executivo"],   // cancelamento e remarcação do dia
  sup_lotes:              ["executivo"],   // saldo e validade — o card de abastecimento

  // ═══════════════════════════════════════════════════════════
  // 🔒 O QUE EU NÃO AMPLIEI, E POR QUÊ
  //
  // 🔴 `farmacia → pacientes`: A TABELA DE IDENTIFICAÇÃO CONTINUA FECHADA.
  //
  // RLS é por LINHA: dar `pacientes` à farmácia entrega nome, CPF, CNS, nome
  // da mãe e endereço para buscar um ou dois campos. A decisão de manter essa
  // tabela fechada à farmácia é antiga e deliberada, e há teste guardando-a.
  //
  // A IDADE saiu desta conta: vem de `pep_episodios.data_nascimento`. Antes
  // a tela avisava que a conferência era parcial — limitação declarada, não
  // defeito silencioso.
  //
  // ⚠️ O QUE SOBROU É `clinico/pessoa-dados.js` (`prontuario, unificado_para`),
  // que acha alergia registrada na ficha antiga de um paciente unificado.
  //
  // `suprimentos → farm_movimentos`: a MESMA tabela guarda movimento de
  // medicamento CONTROLADO (por isso `controlados` está entre os
  // leitores). Dar visibilidade disso ao almoxarifado não é ajuste de
  // permissão, é decisão de custódia — Portaria 344/98. Fica para quem
  // decide o fluxo de controlados no hospital.
  //
  // ✅ `executivo`: RESPONDIDO EM 12/2026 — ver o bloco da Torre acima.
  // A pergunta era se a Torre precisa da LINHA ou de um AGREGADO. Precisa
  // da linha, e o catálogo já dizia isso antes de a pergunta ser feita: o
  // módulo é `clinico: true` e a nota dele avisa que mostra iniciais e
  // prontuário. Cancelamento reincidente sem nome não é acionável.
  // O recorte ficou no PERFIL, não na tabela: quem não deve ver paciente
  // não recebe o módulo — é o que a `migracao-perfis-executivo.sql` faz
  // ao deixar o `gestao` de fora, com a linha comentada para o dia em que
  // a direção decidir o contrário.
  // ═══════════════════════════════════════════════════════════
};

/** Quem LÊ a tabela: a lista do mapa mais os leitores extras. */
export function leitoresDe(tabela, mapa = MAPA_TABELAS, extra = LEITURA_EXTRA) {
  const base = mapa[tabela] || [];
  const mais = (extra[tabela] || []).filter(m => !base.includes(m));
  return [...base, ...mais];
}

/** Os módulos citados no mapa, sem repetição. */
export function modulosCitados(mapa = MAPA_TABELAS) {
  const s = new Set();
  for (const alvos of Object.values(mapa))
    for (const a of alvos) if (a !== TODOS && a !== PROPRIO) s.add(a);
  return [...s].sort();
}
