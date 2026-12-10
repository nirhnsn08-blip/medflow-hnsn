// Catálogo das escalas de enfermagem — os subitens PADRONIZADOS de cada escala
// e suas opções pontuadas. A tela renderiza a partir daqui; o motor
// (escalas-enfermagem.js) soma os pontos. Os ITENS são fixos (Braden é Braden);
// só os CORTES de classificação são editáveis (tabela enf_escala_faixas).
//
// `tipo` diz como a tela e o motor tratam a escala:
//   "soma"   → soma os subitens (guardados como { chave: pontos }).
//   "opcoes" → um valor único escolhido de uma lista (guardado como { valor }).
//   "valor"  → um número direto num intervalo (guardado como { valor }).
//
// Fugulin: os descritores exatos por indicador variam entre versões do
// instrumento — aqui vão rótulos concisos de nível; a equipe valida/ajusta.

const op = (...pares) => pares.map(([v, l]) => ({ v, l }));

export const ESCALAS = {
  braden: {
    nome: "Braden", sub: "Risco de lesão por pressão", tipo: "soma",
    itens: [
      { chave: "percepcao", rotulo: "Percepção sensorial", opcoes: op([1, "Totalmente limitada"], [2, "Muito limitada"], [3, "Levemente limitada"], [4, "Nenhuma limitação"]) },
      { chave: "umidade",   rotulo: "Umidade da pele",     opcoes: op([1, "Constantemente úmida"], [2, "Muito úmida"], [3, "Ocasionalmente úmida"], [4, "Raramente úmida"]) },
      { chave: "atividade", rotulo: "Atividade",           opcoes: op([1, "Acamado"], [2, "Confinado à cadeira"], [3, "Anda ocasionalmente"], [4, "Anda frequentemente"]) },
      { chave: "mobilidade",rotulo: "Mobilidade",          opcoes: op([1, "Totalmente imóvel"], [2, "Muito limitada"], [3, "Levemente limitada"], [4, "Não limitada"]) },
      { chave: "nutricao",  rotulo: "Nutrição",            opcoes: op([1, "Muito pobre"], [2, "Provavelmente inadequada"], [3, "Adequada"], [4, "Excelente"]) },
      { chave: "friccao",   rotulo: "Fricção e cisalhamento", opcoes: op([1, "Problema"], [2, "Problema em potencial"], [3, "Nenhum problema aparente"]) },
    ],
  },
  morse: {
    nome: "Morse", sub: "Risco de queda", tipo: "soma",
    itens: [
      { chave: "historico",  rotulo: "Histórico de queda (3 meses)", opcoes: op([0, "Não"], [25, "Sim"]) },
      { chave: "diagnostico",rotulo: "Diagnóstico secundário",       opcoes: op([0, "Não"], [15, "Sim"]) },
      { chave: "auxilio",    rotulo: "Auxílio na deambulação",       opcoes: op([0, "Nenhum / acamado / profissional"], [15, "Muletas, bengala ou andador"], [30, "Apoia-se nos móveis"]) },
      { chave: "terapia_ev", rotulo: "Terapia EV / dispositivo venoso", opcoes: op([0, "Não"], [20, "Sim"]) },
      { chave: "marcha",     rotulo: "Marcha",                        opcoes: op([0, "Normal / acamado / cadeira"], [10, "Fraca"], [20, "Comprometida"]) },
      { chave: "mental",     rotulo: "Estado mental",                 opcoes: op([0, "Consciente das limitações"], [15, "Superestima / esquece limitações"]) },
    ],
  },
  glasgow: {
    nome: "Glasgow", sub: "Nível de consciência", tipo: "soma",
    itens: [
      { chave: "ocular", rotulo: "Abertura ocular",  opcoes: op([4, "Espontânea"], [3, "Ao som / voz"], [2, "À pressão / dor"], [1, "Ausente"]) },
      { chave: "verbal", rotulo: "Resposta verbal",  opcoes: op([5, "Orientada"], [4, "Confusa"], [3, "Palavras"], [2, "Sons"], [1, "Ausente"]) },
      { chave: "motora", rotulo: "Resposta motora",  opcoes: op([6, "Obedece a ordens"], [5, "Localiza"], [4, "Flexão normal (retirada)"], [3, "Flexão anormal"], [2, "Extensão"], [1, "Ausente"]) },
    ],
  },
  fugulin: {
    nome: "Fugulin", sub: "Grau de dependência", tipo: "soma",
    itens: [
      "estado_mental", "oxigenacao", "sinais_vitais", "motilidade", "deambulacao",
      "alimentacao", "cuidado_corporal", "eliminacao", "terapeutica",
    ].map(chave => ({
      chave,
      rotulo: { estado_mental: "Estado mental", oxigenacao: "Oxigenação", sinais_vitais: "Sinais vitais",
                motilidade: "Motilidade", deambulacao: "Deambulação", alimentacao: "Alimentação",
                cuidado_corporal: "Cuidado corporal / higiene", eliminacao: "Eliminação", terapeutica: "Terapêutica" }[chave],
      opcoes: op([1, "1 — independente"], [2, "2 — dependência leve"], [3, "3 — dependência moderada"], [4, "4 — dependência total"]),
    })),
  },
  dor: {
    nome: "Dor", sub: "Intensidade (0–10)", tipo: "valor", min: 0, max: 10,
  },
  rass: {
    nome: "RASS", sub: "Sedação / agitação", tipo: "opcoes",
    opcoes: op(
      [4, "+4 Combativo"], [3, "+3 Muito agitado"], [2, "+2 Agitado"], [1, "+1 Inquieto"],
      [0, "0 Alerta e calmo"], [-1, "−1 Sonolento"], [-2, "−2 Sedação leve"],
      [-3, "−3 Sedação moderada"], [-4, "−4 Sedação profunda"], [-5, "−5 Não desperta"],
    ),
  },
  flebite: {
    nome: "Flebite", sub: "Grau do acesso venoso (INS)", tipo: "opcoes", pedeSitio: true,
    opcoes: op(
      [0, "Grau 0 — sem sinais"],
      [1, "Grau 1 — eritema, com ou sem dor"],
      [2, "Grau 2 — dor + eritema e/ou edema"],
      [3, "Grau 3 — + cordão venoso palpável"],
      [4, "Grau 4 — + cordão > 2,5 cm / drenagem purulenta"],
    ),
  },

  // ═══════════════════════════════════════════════════════════
  // ESCALAS DE TERAPIA INTENSIVA (12/2026)
  //
  // Entram no MESMO catálogo e na MESMA tabela (`enf_escalas`) das outras:
  // escala de UTI não é outra espécie de escala, é escala aplicada na UTI.
  // Uma tabela `uti_escalas` separada faria a mesma pergunta ter duas
  // respostas conforme o leito do paciente — e o prontuário é único
  // (CFM 1.638/2002).
  //
  // ⚠️ O CAM-ICU NÃO ESTÁ AQUI. Ele não é soma nem valor: é um algoritmo de
  // quatro aspectos com uma condição de aplicabilidade (RASS). Mora em
  // `src/uti/delirium.js`, com motor próprio e teste.
  // ═══════════════════════════════════════════════════════════

  // Dor em quem NÃO consegue relatar — o buraco que a escala 0–10 deixa na
  // UTI. Paciente sedado e intubado não dá nota para a própria dor, e
  // "não relatou dor" vinha sendo lido como "não tem dor".
  bps: {
    nome: "BPS", sub: "Dor em paciente sedado e ventilado (3–12)", tipo: "soma",
    itens: [
      { chave: "facial", rotulo: "Expressão facial", opcoes: op([1, "Relaxada"], [2, "Parcialmente tensa"], [3, "Totalmente tensa"], [4, "Fazendo careta"]) },
      { chave: "membros", rotulo: "Membros superiores", opcoes: op([1, "Sem movimento"], [2, "Parcialmente fletidos"], [3, "Totalmente fletidos com flexão dos dedos"], [4, "Permanentemente retraídos"]) },
      { chave: "ventilacao", rotulo: "Adaptação à ventilação mecânica", opcoes: op([1, "Tolerando"], [2, "Tossindo, mas tolerando a maior parte do tempo"], [3, "Brigando com o ventilador"], [4, "Impossível ventilar"]) },
    ],
  },

  // Alternativa ao BPS que serve TAMBÉM a extubado: o 4º item troca de
  // pergunta conforme o paciente esteja ou não no ventilador.
  cpot: {
    nome: "CPOT", sub: "Dor em paciente crítico (0–8)", tipo: "soma",
    itens: [
      { chave: "facial", rotulo: "Expressão facial", opcoes: op([0, "Relaxada, neutra"], [1, "Tensa (franze a testa, orbital contraída)"], [2, "Fazendo careta"]) },
      { chave: "corporais", rotulo: "Movimentos corporais", opcoes: op([0, "Ausência de movimentos"], [1, "Proteção (movimentos lentos e cautelosos)"], [2, "Inquietação / agitação"]) },
      { chave: "muscular", rotulo: "Tensão muscular", opcoes: op([0, "Relaxado"], [1, "Tenso, rígido"], [2, "Muito tenso ou rígido"]) },
      { chave: "ventilador", rotulo: "Ventilador (intubado) OU vocalização (extubado)", opcoes: op([0, "Tolerando / fala em tom normal ou calado"], [1, "Tossindo mas tolerando / suspiros, gemidos"], [2, "Brigando com o ventilador / chorando, soluçando"]) },
    ],
  },

  // Sedação por resposta ao estímulo. Mais antiga que a RASS e ainda muito
  // usada; fica disponível para a equipe que trabalha com ela.
  ramsay: {
    nome: "Ramsay", sub: "Nível de sedação (1–6)", tipo: "opcoes",
    opcoes: op(
      [1, "1 — ansioso, agitado ou inquieto"],
      [2, "2 — cooperativo, orientado e tranquilo"],
      [3, "3 — sonolento, responde a comandos"],
      [4, "4 — dormindo, resposta rápida a estímulo glabelar / som alto"],
      [5, "5 — dormindo, resposta lenta a estímulo"],
      [6, "6 — sem resposta a estímulo"],
    ),
  },

  // 🔴 FRAQUEZA ADQUIRIDA NA UTI. Seis grupos musculares dos DOIS lados,
  // 0–5 cada: total 0–60, e abaixo de 48 define fraqueza adquirida na UTI.
  // Só é aplicável em paciente desperto e cooperativo (RASS ≥ −1), e a tela
  // precisa dizer isso em vez de aceitar zeros de quem está sedado.
  mrc: {
    nome: "MRC", sub: "Força muscular — fraqueza adquirida na UTI (0–60)", tipo: "soma",
    exigeDesperto: true,
    itens: [
      ["ombro_d", "Abdução de ombro — direito"], ["ombro_e", "Abdução de ombro — esquerdo"],
      ["cotovelo_d", "Flexão de cotovelo — direito"], ["cotovelo_e", "Flexão de cotovelo — esquerdo"],
      ["punho_d", "Extensão de punho — direito"], ["punho_e", "Extensão de punho — esquerdo"],
      ["quadril_d", "Flexão de quadril — direito"], ["quadril_e", "Flexão de quadril — esquerdo"],
      ["joelho_d", "Extensão de joelho — direito"], ["joelho_e", "Extensão de joelho — esquerdo"],
      ["tornozelo_d", "Dorsiflexão de tornozelo — direito"], ["tornozelo_e", "Dorsiflexão de tornozelo — esquerdo"],
    ].map(([chave, rotulo]) => ({
      chave, rotulo,
      opcoes: op([0, "0 — nenhuma contração"], [1, "1 — contração visível sem movimento"], [2, "2 — movimento sem vencer a gravidade"],
                 [3, "3 — vence a gravidade"], [4, "4 — vence resistência parcial"], [5, "5 — força normal"]),
    })),
  },

  // Mobilização precoce: onde o paciente chegou HOJE. É o indicador que faz
  // a fisioterapia e a enfermagem falarem a mesma língua na visita.
  ims: {
    nome: "IMS", sub: "Mobilidade na UTI (0–10)", tipo: "opcoes",
    opcoes: op(
      [0, "0 — nada (deitado, sem mobilização ativa)"],
      [1, "1 — exercícios passivos no leito"],
      [2, "2 — sentado no leito, exercícios ativos"],
      [3, "3 — transferido passivamente para a poltrona"],
      [4, "4 — senta na beira do leito"],
      [5, "5 — fica de pé"],
      [6, "6 — transfere-se do leito para a poltrona"],
      [7, "7 — marcha estacionária"],
      [8, "8 — caminha com ajuda de 2 pessoas"],
      [9, "9 — caminha com ajuda de 1 pessoa"],
      [10, "10 — caminha sozinho (com ou sem auxílio de marcha)"],
    ),
  },
};

// Ordem em que aparecem na tela.
export const ORDEM_ESCALAS = ["braden", "morse", "dor", "flebite", "glasgow", "rass", "fugulin"];

// As que a UTI usa, na ordem da visita à beira-leito: primeiro o nível de
// consciência (que decide se as outras são aplicáveis), depois dor, depois
// função. Fica separado de ORDEM_ESCALAS para não encher a tela da
// enfermaria com instrumento que ela não usa.
export const ORDEM_ESCALAS_UTI = ["rass", "ramsay", "glasgow", "bps", "cpot", "dor", "mrc", "ims", "braden", "morse", "flebite"];

// Estágios de lesão por pressão (NPUAP/EPUAP).
export const ESTAGIOS_LPP = [
  { v: "1", l: "Estágio 1 — eritema não branqueável" },
  { v: "2", l: "Estágio 2 — perda parcial (derme exposta)" },
  { v: "3", l: "Estágio 3 — perda total da pele" },
  { v: "4", l: "Estágio 4 — perda total de tecido (expõe estrutura)" },
  { v: "nao_classificavel", l: "Não classificável" },
  { v: "tissular_profunda", l: "Tissular profunda (suspeita)" },
];
