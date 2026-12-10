// ═══════════════════════════════════════════════════════════
// DROGAS EM INFUSÃO CONTÍNUA — dose a partir da vazão da bomba
//
// Na UTI a bomba mostra mL/h e a prescrição fala em dose. A conversão é
// feita de cabeça, na calculadora do celular, dezenas de vezes por dia. É
// a conta mais repetida e menos registrada de um hospital.
//
//   dose = (vazão_mL/h × concentração_µg/mL) ÷ (peso_kg × 60)
//
// ── 🔴 O ERRO QUE ESTE ARQUIVO EXISTE PARA IMPEDIR ──────────
//
// NÃO É A ARITMÉTICA. É A UNIDADE.
//
// Cada droga de infusão contínua tem a SUA unidade, e elas não são
// intercambiáveis:
//
//   · noradrenalina, dobutamina, nitroprussiato → µg/kg/MIN
//   · fentanil, dexmedetomidina                 → µg/kg/HORA
//   · midazolam, propofol, cetamina             → mg/kg/HORA
//   · nitroglicerina                            → µg/MIN  (SEM peso!)
//   · vasopressina                              → U/MIN   (SEM peso!)
//
// Trocar minuto por hora é um fator 60. Esquecer o peso num paciente de
// 70 kg é um fator 70. Um sistema que ofereça UM campo de dose e UMA
// unidade convida ao erro: alguém vai digitar fentanil em µg/kg/min, e
// 2 µg/kg/min é sessenta vezes a dose de 2 µg/kg/h.
//
// Aqui a unidade VEM DA DROGA, não do usuário. Pedir dose em µg/kg/min
// para a nitroglicerina devolve recusa com a explicação, em vez de um
// número plausível e errado. E as drogas sem peso não aceitam peso: o
// cálculo simplesmente não o usa.
//
// ── O QUE NÃO ESTÁ AQUI, DE PROPÓSITO ───────────────────────
//
// A DOSE EQUIVALENTE DE NORADRENALINA (somar todos os vasopressores num
// número só, para comparar pacientes) NÃO foi implementada. Os fatores de
// conversão variam entre as publicações, especialmente para vasopressina e
// fenilefrina, e um fator errado faria um paciente parecer menos grave do
// que está. O painel mostra as drogas UMA POR UMA, com a dose e a faixa de
// cada uma — que é o que a visita discute de verdade.
//
// Mesma régua do SAPS 3 em `gravidade.js`: número que não dá para
// sustentar não entra.
//
// ⚠️ APOIO AO CÁLCULO, NÃO PRESCRIÇÃO. A conduta é do médico.
//
// Sem rede, sem React.
// ═══════════════════════════════════════════════════════════

/**
 * Catálogo das drogas de infusão contínua da UTI.
 *
 * `unidade` é a ÚNICA em que a droga é dosada. `porPeso` e `porMinuto`
 * dizem como o cálculo se comporta. `diluicaoPadrao` é a do HNSN — a
 * equipe confere e ajusta; os números abaixo são o ponto de partida, não
 * uma imposição.
 */
export const DROGAS = {
  noradrenalina: {
    nome: "Noradrenalina", classe: "vasopressor",
    unidade: "µg/kg/min", porPeso: true, porMinuto: true,
    faixa: [0.01, 3], faixaUsual: [0.05, 1],
    diluicaoPadrao: { mg: 16, volume_ml: 250, rotulo: "16 mg (4 ampolas de 4 mg) em 250 mL" },
    alerta: "Acesso central preferencial — extravasamento causa necrose.",
  },
  adrenalina: {
    nome: "Adrenalina", classe: "vasopressor",
    unidade: "µg/kg/min", porPeso: true, porMinuto: true,
    faixa: [0.01, 2], faixaUsual: [0.05, 0.5],
    diluicaoPadrao: { mg: 6, volume_ml: 100, rotulo: "6 mg (6 ampolas de 1 mg) em 100 mL" },
  },
  dopamina: {
    nome: "Dopamina", classe: "vasopressor",
    unidade: "µg/kg/min", porPeso: true, porMinuto: true,
    faixa: [1, 20], faixaUsual: [5, 15],
    diluicaoPadrao: { mg: 250, volume_ml: 250, rotulo: "250 mg (5 ampolas de 50 mg) em 250 mL" },
  },
  dobutamina: {
    nome: "Dobutamina", classe: "inotrópico",
    unidade: "µg/kg/min", porPeso: true, porMinuto: true,
    faixa: [1, 20], faixaUsual: [2.5, 10],
    diluicaoPadrao: { mg: 250, volume_ml: 250, rotulo: "250 mg (1 frasco) em 250 mL" },
  },
  nitroprussiato: {
    nome: "Nitroprussiato de sódio", classe: "vasodilatador",
    unidade: "µg/kg/min", porPeso: true, porMinuto: true,
    faixa: [0.3, 10], faixaUsual: [0.5, 3],
    diluicaoPadrao: { mg: 50, volume_ml: 250, rotulo: "50 mg (1 ampola) em 250 mL" },
    alerta: "🔴 FOTOSSENSÍVEL: proteger o frasco e o equipo da luz. Acima de 2 µg/kg/min por tempo prolongado, risco de intoxicação por cianeto.",
  },
  nitroglicerina: {
    nome: "Nitroglicerina", classe: "vasodilatador",
    // 🔴 SEM PESO. A nitroglicerina é dosada em µg/MIN, e um sistema que
    // a tratasse como µg/kg/min multiplicaria a dose pelo peso.
    unidade: "µg/min", porPeso: false, porMinuto: true,
    faixa: [5, 200], faixaUsual: [10, 100],
    diluicaoPadrao: { mg: 50, volume_ml: 250, rotulo: "50 mg em 250 mL" },
    alerta: "Dose em µg/MIN, NÃO por quilo.",
  },
  vasopressina: {
    nome: "Vasopressina", classe: "vasopressor",
    // Unidade internacional, sem peso, por minuto. Nada em comum com as
    // outras — é o caso que prova por que a unidade mora na droga.
    unidade: "U/min", porPeso: false, porMinuto: true, emUnidades: true,
    faixa: [0.01, 0.06], faixaUsual: [0.01, 0.04],
    diluicaoPadrao: { unidades: 20, volume_ml: 100, rotulo: "20 U em 100 mL" },
    alerta: "Dose FIXA em U/min, não titulada por peso. Acima de 0,04 U/min o ganho é pequeno e a isquemia aumenta.",
  },
  midazolam: {
    nome: "Midazolam", classe: "sedativo",
    unidade: "mg/kg/h", porPeso: true, porMinuto: false,
    faixa: [0.01, 0.3], faixaUsual: [0.02, 0.1],
    diluicaoPadrao: { mg: 150, volume_ml: 150, rotulo: "150 mg (3 ampolas de 50 mg) em 150 mL" },
  },
  propofol: {
    nome: "Propofol", classe: "sedativo",
    unidade: "mg/kg/h", porPeso: true, porMinuto: false,
    faixa: [0.5, 5], faixaUsual: [1, 4],
    diluicaoPadrao: { mg: 1000, volume_ml: 100, rotulo: "1% puro (10 mg/mL)" },
    alerta: "Acima de 4 mg/kg/h por mais de 48 h: risco de síndrome da infusão de propofol.",
  },
  fentanil: {
    nome: "Fentanil", classe: "analgésico",
    // 🔴 POR HORA. 2 µg/kg/min seriam SESSENTA VEZES a dose de 2 µg/kg/h.
    unidade: "µg/kg/h", porPeso: true, porMinuto: false,
    faixa: [0.3, 10], faixaUsual: [0.5, 5],
    diluicaoPadrao: { mg: 1.5, volume_ml: 100, rotulo: "1.500 µg (30 mL de 50 µg/mL) em 100 mL" },
  },
  dexmedetomidina: {
    nome: "Dexmedetomidina", classe: "sedativo",
    unidade: "µg/kg/h", porPeso: true, porMinuto: false,
    faixa: [0.1, 1.5], faixaUsual: [0.2, 1.4],
    diluicaoPadrao: { mg: 0.2, volume_ml: 50, rotulo: "200 µg em 50 mL" },
    alerta: "Bradicardia e hipotensão são esperadas. Não produz sedação profunda — não serve para quem precisa de RASS −4.",
  },
  cetamina: {
    nome: "Cetamina", classe: "sedativo",
    unidade: "mg/kg/h", porPeso: true, porMinuto: false,
    faixa: [0.1, 3], faixaUsual: [0.2, 1.5],
    diluicaoPadrao: { mg: 500, volume_ml: 100, rotulo: "500 mg em 100 mL" },
  },
};

export const ORDEM_DROGAS = [
  "noradrenalina", "adrenalina", "vasopressina", "dopamina", "dobutamina",
  "nitroprussiato", "nitroglicerina",
  "fentanil", "midazolam", "propofol", "dexmedetomidina", "cetamina",
];

const num = v => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Concentração da bolsa em µg/mL (ou U/mL, para a vasopressina).
 */
export function concentracao({ mg, unidades, volume_ml } = {}) {
  const vol = num(volume_ml);
  if (vol == null || vol <= 0) return { valor: null, unidade: null, porQue: "Volume da diluição não informado." };
  const u = num(unidades);
  if (u != null) {
    if (u <= 0) return { valor: null, unidade: null, porQue: "Quantidade de unidades inválida." };
    return { valor: u / vol, unidade: "U/mL", porQue: `${u} U em ${vol} mL.` };
  }
  const m = num(mg);
  if (m == null || m <= 0) return { valor: null, unidade: null, porQue: "Quantidade da droga não informada." };
  return { valor: (m * 1000) / vol, unidade: "µg/mL", porQue: `${m} mg em ${vol} mL.` };
}

/**
 * DOSE a partir da vazão da bomba.
 *
 * ⚠️ O resultado devolve a entrada do catálogo em `info`, NÃO em
 * `droga`. Chamava-se `droga` e sobrescrevia silenciosamente a CHAVE
 * `droga` de quem espalhasse `{ ...infusao, ...resultado }` — o teste do
 * resumo pegou. `droga` segue sendo a chave ("noradrenalina"); `info` é
 * a ficha dela.
 *
 * 🔴 A unidade vem da DROGA. Peso é pedido só se a droga é por peso, e
 * ignorado se não é. Droga desconhecida devolve recusa, nunca um número.
 */
export function doseDaVazao({ droga, vazao_ml_h, peso_kg, diluicao } = {}) {
  const d = DROGAS[droga];
  if (!d) {
    return { valor: null, unidade: null, porQue: `Droga "${droga ?? "(não informada)"}" não está no catálogo. A unidade de dose depende da droga, então não há como calcular sem saber qual é.` };
  }
  const vazao = num(vazao_ml_h);
  if (vazao == null || vazao < 0) {
    return { valor: null, unidade: d.unidade, info: d, porQue: "Vazão da bomba não informada." };
  }

  const dil = diluicao || d.diluicaoPadrao;
  const conc = concentracao(dil);
  if (conc.valor == null) {
    return { valor: null, unidade: d.unidade, info: d, porQue: `Não dá para calcular sem a diluição: ${conc.porQue}` };
  }

  // Quantidade de droga por hora, na unidade-base (µg ou U).
  let porHora = vazao * conc.valor;

  // Peso: exigido só por quem é dosado por quilo.
  if (d.porPeso) {
    const p = num(peso_kg);
    if (p == null || p <= 0) {
      return { valor: null, unidade: d.unidade, info: d, porQue: `${d.nome} é dosada em ${d.unidade} — sem o peso do paciente a dose não existe.` };
    }
    porHora = porHora / p;
  }

  // µg → mg, para as drogas dosadas em mg.
  if (d.unidade.startsWith("mg")) porHora = porHora / 1000;

  const valor = d.porMinuto ? porHora / 60 : porHora;
  const arred = Math.round(valor * 1000) / 1000;

  return {
    valor: arred, unidade: d.unidade, info: d,
    concentracao: conc,
    ...faixaDe(d, arred),
    porQue: `${vazao} mL/h × ${Math.round(conc.valor * 100) / 100} ${conc.unidade}${d.porPeso ? ` ÷ ${num(peso_kg)} kg` : ""}${d.porMinuto ? " ÷ 60 min" : ""}.`,
  };
}

/**
 * VAZÃO a partir da dose — o caminho inverso, que é como se PRESCREVE.
 *
 * ⚠️ `unidadeInformada` é conferida contra a da droga. Pedir
 * nitroglicerina em µg/kg/min devolve recusa com a explicação, em vez de
 * um número plausível multiplicado pelo peso.
 */
export function vazaoDaDose({ droga, dose, unidadeInformada, peso_kg, diluicao } = {}) {
  const d = DROGAS[droga];
  if (!d) return { valor: null, porQue: `Droga "${droga ?? "(não informada)"}" não está no catálogo.` };

  if (unidadeInformada && String(unidadeInformada).replace(/\s/g, "") !== d.unidade.replace(/\s/g, "")) {
    return {
      valor: null, unidade: "mL/h", info: d,
      porQue: `🔴 UNIDADE TROCADA. ${d.nome} é dosada em ${d.unidade}, e a prescrição veio em ${unidadeInformada}. ${
        d.unidade.includes("/min") && String(unidadeInformada).includes("/h") ? "Minuto e hora diferem por um fator 60."
        : d.unidade.includes("/h") && String(unidadeInformada).includes("/min") ? "Hora e minuto diferem por um fator 60."
        : !d.porPeso ? "Esta droga NÃO é dosada por quilo." : "Esta droga É dosada por quilo."
      } Confira a prescrição antes de programar a bomba.`,
    };
  }

  const ds = num(dose);
  if (ds == null || ds < 0) return { valor: null, unidade: "mL/h", info: d, porQue: "Dose não informada." };

  const dil = diluicao || d.diluicaoPadrao;
  const conc = concentracao(dil);
  if (conc.valor == null) return { valor: null, unidade: "mL/h", info: d, porQue: `Não dá para calcular sem a diluição: ${conc.porQue}` };

  let porHora = d.porMinuto ? ds * 60 : ds;
  if (d.unidade.startsWith("mg")) porHora = porHora * 1000;
  if (d.porPeso) {
    const p = num(peso_kg);
    if (p == null || p <= 0) return { valor: null, unidade: "mL/h", info: d, porQue: `${d.nome} é dosada em ${d.unidade} — sem o peso não há vazão.` };
    porHora = porHora * p;
  }
  const vazao = porHora / conc.valor;
  return {
    valor: Math.round(vazao * 100) / 100, unidade: "mL/h", info: d,
    concentracao: conc,
    ...faixaDe(d, ds),
    porQue: `Para ${ds} ${d.unidade} com ${dil.rotulo || "a diluição informada"}.`,
  };
}

/** Onde a dose cai na faixa da própria droga. */
function faixaDe(d, valor) {
  if (valor == null) return { nivel: null, naFaixa: null };
  const [min, max] = d.faixa;
  const [uMin, uMax] = d.faixaUsual || d.faixa;
  if (valor > max) return { nivel: "vermelho", naFaixa: false, aviso: `Acima do máximo descrito para ${d.nome} (${max} ${d.unidade}). Confira a diluição, a vazão e o peso.` };
  if (valor > 0 && valor < min) return { nivel: "amarelo", naFaixa: false, aviso: `Abaixo da faixa descrita para ${d.nome} (mínimo ${min} ${d.unidade}).` };
  if (valor > uMax) return { nivel: "laranja", naFaixa: true, aviso: `Dose alta: acima da faixa usual de ${d.nome} (${uMin}–${uMax} ${d.unidade}).` };
  return { nivel: "verde", naFaixa: true };
}

/**
 * O resumo das infusões de um leito — o que a visita lê.
 *
 * Mostra droga por droga. 🔴 Não soma vasopressores num número só: os
 * fatores de equivalência divergem entre as publicações, e um fator errado
 * faria um paciente parecer menos grave do que está.
 */
export function resumoDeInfusoes(infusoes, peso_kg) {
  const linhas = [];
  let vasopressores = 0, sedativos = 0, semCalculo = 0;
  for (const i of infusoes || []) {
    const r = doseDaVazao({ ...i, peso_kg: i.peso_kg ?? peso_kg });
    linhas.push({ ...i, ...r });
    if (r.valor == null) { semCalculo++; continue; }
    if (r.info?.classe === "vasopressor") vasopressores++;
    if (r.info?.classe === "sedativo") sedativos++;
  }
  return {
    linhas,
    vasopressores, sedativos, semCalculo,
    emDoseAlta: linhas.filter(l => l.nivel === "laranja" || l.nivel === "vermelho"),
    alertas: linhas.filter(l => l.info?.alerta).map(l => ({ droga: l.info.nome, alerta: l.info.alerta })),
  };
}
