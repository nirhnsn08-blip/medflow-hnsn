// ═══════════════════════════════════════════════════════════
// GRAVIDADE — SOFA e SAPS 3
//
// A RDC 7/2010 (art. 48) manda a UTI calcular índice de gravidade por
// "sistema de classificação de severidade recomendado pela literatura", sem
// nomear qual. Este arquivo entrega os dois que o Brasil usa:
//
//   · SOFA  — disfunção de órgãos, calculado AQUI, todo dia, por 6 sistemas.
//   · SAPS 3 — gravidade na admissão, REGISTRADO aqui, não recalculado.
//
// ── POR QUE O SAPS 3 NÃO É CALCULADO ───────────────────────
//
// 🔴 Decisão deliberada, não preguiça. O SAPS 3 tem 20 variáveis com pesos
// publicados, e a probabilidade de óbito sai de uma equação logística com
// coeficiente REGIONAL. As fontes públicas da equação da América do Sul
// divergem no SINAL do intercepto — e esse número alimenta a razão de
// mortalidade padronizada, que é COMO O SERVIÇO SE COMPARA com os outros.
//
// Um SAPS 3 invertido não apareceria como erro: apareceria como um hospital
// que mata mais (ou menos) do que mata. Então aqui ele é um valor
// REGISTRADO — o serviço já o calcula para o benchmarking da AMIB, no
// Epimed ou na mão — e o sistema guarda, valida a faixa e usa. Quando
// alguém conferir a equação no artigo original (Moreno, 2005), o cálculo
// entra; até lá, `probabilidadeObito` devolve null COM motivo.
//
// Isto é o mesmo que a Torre faz com número que não deu para ler: declara
// em vez de preencher.
//
// ── E O SOFA, POR QUE É CALCULADO ──────────────────────────
//
// Porque a tabela do SOFA é aritmética simples, publicada e estável desde
// 1996 (Vincent et al.), e cada corte está escrito abaixo onde pode ser
// conferido linha por linha. Não há coeficiente para errar o sinal.
//
// 🔴 E A REGRA QUE OS OUTROS SISTEMAS QUEBRAM: componente não medido NÃO
// VALE ZERO PONTO. Zero ponto significa "órgão funcionando". SOFA de 6 com
// bilirrubina e plaquetas sem coleta é um SOFA de 6 PARCIAL, e comparar com
// o de ontem (completo) é comparar coisas diferentes. O motor devolve
// `faltando` e `completo`, e a tela mostra quantos sistemas entraram.
//
// Sem rede, sem React.
// ═══════════════════════════════════════════════════════════

/**
 * Os seis sistemas do SOFA, com os cortes à vista.
 *
 * Cada `pontos` recebe a medida e devolve 0–4, ou `null` quando a medida
 * não foi feita. Nunca 0 por ausência.
 */
export const SISTEMAS_SOFA = [
  {
    chave: "respiratorio", nome: "Respiratório", medida: "PaO₂/FiO₂ (mmHg)",
    campos: ["pao2", "fio2", "suporte_ventilatorio"],
    corte: "≥400=0 · <400=1 · <300=2 · <200 com suporte=3 · <100 com suporte=4",
    nota: "Os pontos 3 e 4 EXIGEM suporte ventilatório (VM ou VNI). Sem suporte, a relação baixa fica em 2 — é a tabela original, não um arredondamento nosso.",
  },
  {
    chave: "coagulacao", nome: "Coagulação", medida: "Plaquetas (×10³/µL)",
    campos: ["plaquetas"],
    corte: "≥150=0 · <150=1 · <100=2 · <50=3 · <20=4",
  },
  {
    chave: "hepatico", nome: "Hepático", medida: "Bilirrubina total (mg/dL)",
    campos: ["bilirrubina"],
    corte: "<1,2=0 · 1,2–1,9=1 · 2,0–5,9=2 · 6,0–11,9=3 · ≥12,0=4",
  },
  {
    chave: "cardiovascular", nome: "Cardiovascular", medida: "PAM e droga vasoativa",
    campos: ["pam_mmhg", "dopamina", "dobutamina", "noradrenalina", "adrenalina"],
    corte: "PAM ≥70=0 · PAM <70=1 · dopa ≤5 ou dobuta qualquer dose=2 · dopa >5 ou nora/adre ≤0,1=3 · dopa >15 ou nora/adre >0,1=4",
    nota: "Doses em µg/kg/min. A droga vale mais que a PAM: paciente com PAM 75 EM noradrenalina não está com 0 ponto — a pressão está sendo sustentada.",
  },
  {
    chave: "neurologico", nome: "Neurológico", medida: "Escala de Glasgow",
    campos: ["glasgow"],
    corte: "15=0 · 13–14=1 · 10–12=2 · 6–9=3 · <6=4",
    nota: "Em paciente sedado, o Glasgow mede a sedação, não o cérebro. Registre o melhor Glasgow do dia ou marque como não avaliado — ponto 4 por midazolam é SOFA inflado.",
  },
  {
    chave: "renal", nome: "Renal", medida: "Creatinina (mg/dL) ou diurese (mL/dia)",
    campos: ["creatinina", "diurese_24h"],
    corte: "creat <1,2=0 · 1,2–1,9=1 · 2,0–3,4=2 · 3,5–4,9 ou diurese <500=3 · ≥5,0 ou diurese <200=4",
    nota: "Vale o PIOR dos dois: anúria com creatinina ainda normal é 4 ponto, e é o caso que a creatinina sozinha perde nas primeiras 24 h.",
  },
];

const num = v => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Respiratório: 0–4, ou null sem PaO₂/FiO₂. */
export function sofaRespiratorio({ pao2, fio2, suporte_ventilatorio } = {}) {
  const p = num(pao2), f = num(fio2);
  if (p == null || f == null || f <= 0) return null;
  // FiO₂ aceita 0,21–1,0 ou 21–100: a beira do leito escreve dos dois jeitos.
  const fracao = f > 1 ? f / 100 : f;
  const rel = p / fracao;
  const comSuporte = suporte_ventilatorio === true;
  if (rel < 100 && comSuporte) return 4;
  if (rel < 200 && comSuporte) return 3;
  if (rel < 300) return 2;
  if (rel < 400) return 1;
  return 0;
}

/** Coagulação: 0–4, ou null sem plaquetas. */
export function sofaCoagulacao({ plaquetas } = {}) {
  const v = num(plaquetas);
  if (v == null) return null;
  if (v < 20) return 4;
  if (v < 50) return 3;
  if (v < 100) return 2;
  if (v < 150) return 1;
  return 0;
}

/** Hepático: 0–4, ou null sem bilirrubina. */
export function sofaHepatico({ bilirrubina } = {}) {
  const v = num(bilirrubina);
  if (v == null) return null;
  if (v >= 12) return 4;
  if (v >= 6) return 3;
  if (v >= 2) return 2;
  if (v >= 1.2) return 1;
  return 0;
}

/**
 * Cardiovascular: 0–4, ou null sem PAM e sem droga.
 *
 * ⚠️ A ORDEM IMPORTA. Testa-se a droga ANTES da PAM, porque PAM normal com
 * noradrenalina correndo é pressão sustentada, não pressão boa.
 */
export function sofaCardiovascular({ pam_mmhg, dopamina, dobutamina, noradrenalina, adrenalina } = {}) {
  const dopa = num(dopamina) ?? 0;
  const dobu = num(dobutamina) ?? 0;
  const nora = num(noradrenalina) ?? 0;
  const adre = num(adrenalina) ?? 0;
  if (dopa > 15 || nora > 0.1 || adre > 0.1) return 4;
  if (dopa > 5 || nora > 0 || adre > 0) return 3;
  if (dopa > 0 || dobu > 0) return 2;
  const p = num(pam_mmhg);
  if (p == null) return null;
  return p < 70 ? 1 : 0;
}

/** Neurológico: 0–4, ou null sem Glasgow. */
export function sofaNeurologico({ glasgow } = {}) {
  const v = num(glasgow);
  if (v == null) return null;
  if (v < 6) return 4;
  if (v <= 9) return 3;
  if (v <= 12) return 2;
  if (v <= 14) return 1;
  return 0;
}

/** Renal: 0–4 pelo PIOR entre creatinina e diurese, ou null sem os dois. */
export function sofaRenal({ creatinina, diurese_24h } = {}) {
  const c = num(creatinina), d = num(diurese_24h);
  if (c == null && d == null) return null;
  let porCreat = null;
  if (c != null) {
    if (c >= 5) porCreat = 4;
    else if (c >= 3.5) porCreat = 3;
    else if (c >= 2) porCreat = 2;
    else if (c >= 1.2) porCreat = 1;
    else porCreat = 0;
  }
  let porDiurese = null;
  if (d != null) {
    if (d < 200) porDiurese = 4;
    else if (d < 500) porDiurese = 3;
    else porDiurese = 0;      // acima de 500 mL/dia a diurese não pontua
  }
  return Math.max(porCreat ?? -1, porDiurese ?? -1);
}

const CALCULOS = {
  respiratorio: sofaRespiratorio,
  coagulacao: sofaCoagulacao,
  hepatico: sofaHepatico,
  cardiovascular: sofaCardiovascular,
  neurologico: sofaNeurologico,
  renal: sofaRenal,
};

/**
 * O SOFA do dia.
 *
 * Devolve `{ total, porSistema, faltando, completo, maximoPossivel }`.
 *
 * 🔴 `total` é a soma do que FOI MEDIDO, e `completo` diz se os seis
 * entraram. `faltando` lista os sistemas sem medida — é o que transforma
 * "SOFA 6" em "SOFA 6 de 4 sistemas", que é uma informação diferente.
 * `total` é null quando NADA foi medido: SOFA zero é paciente com os seis
 * órgãos funcionando, não paciente sem exame.
 */
export function calcularSofa(medidas = {}) {
  const porSistema = {};
  const faltando = [];
  let total = 0, medidos = 0;

  for (const s of SISTEMAS_SOFA) {
    const p = CALCULOS[s.chave](medidas);
    porSistema[s.chave] = p;
    if (p == null) faltando.push(s.chave);
    else { total += p; medidos++; }
  }

  return {
    total: medidos > 0 ? total : null,
    porSistema,
    faltando,
    medidos,
    completo: faltando.length === 0,
    maximoPossivel: medidos * 4,
  };
}

/**
 * O DELTA-SOFA, que é o que a visita discute de verdade.
 *
 * Piorou ou melhorou desde ontem? Só responde quando os DOIS dias têm os
 * mesmos sistemas medidos — senão a diferença é diferença de coleta, não de
 * paciente, e é assim que um painel "mostra melhora" num dia em que o
 * laboratório não rodou.
 */
export function deltaSofa(hoje, ontem) {
  if (!hoje || !ontem || hoje.total == null || ontem.total == null) {
    return { delta: null, comparavel: false, porQue: "Falta o SOFA de um dos dois dias." };
  }
  const mesmos = SISTEMAS_SOFA.every(s =>
    (hoje.porSistema[s.chave] == null) === (ontem.porSistema[s.chave] == null));
  if (!mesmos) {
    return {
      delta: null, comparavel: false,
      porQue: "Os dois dias não mediram os mesmos sistemas — a diferença seria de coleta, não do paciente.",
    };
  }
  const delta = hoje.total - ontem.total;
  return {
    delta, comparavel: true,
    piorou: delta > 0, melhorou: delta < 0,
    porQue: delta === 0 ? "SOFA estável." : `SOFA ${delta > 0 ? "subiu" : "caiu"} ${Math.abs(delta)} ponto${Math.abs(delta) > 1 ? "s" : ""}.`,
  };
}

// ── SAPS 3 ─────────────────────────────────────────────────

/** Faixa válida do escore SAPS 3 na admissão (inclui o offset de 16). */
export const SAPS3_MIN = 16;
export const SAPS3_MAX = 217;

/**
 * Valida o SAPS 3 REGISTRADO e diz, sem rodeio, que a probabilidade não
 * sai daqui.
 */
export function registrarSaps3(valor) {
  const v = num(valor);
  if (v == null) {
    return { escore: null, valido: false, probabilidadeObito: null, porQue: "SAPS 3 não informado." };
  }
  if (v < SAPS3_MIN || v > SAPS3_MAX) {
    return {
      escore: null, valido: false, probabilidadeObito: null,
      porQue: `SAPS 3 fora da faixa possível (${SAPS3_MIN}–${SAPS3_MAX}). Todo paciente recebe 16 pontos de offset, então não existe SAPS 3 abaixo de ${SAPS3_MIN}.`,
    };
  }
  return {
    escore: v, valido: true,
    probabilidadeObito: null,
    porQue: "Escore registrado. A probabilidade de óbito NÃO é calculada aqui: a equação regional do SAPS 3 precisa ser conferida no artigo original (Moreno, 2005) antes de virar número — as fontes públicas divergem no sinal do intercepto.",
  };
}
