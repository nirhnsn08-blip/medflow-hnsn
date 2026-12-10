// ═══════════════════════════════════════════════════════════
// BALANÇO HÍDRICO — por plantão, por 24 h e ACUMULADO
//
// É a conta mais feita de uma UTI e a que mais sai errada. O sistema atual
// do Valentrax já guardava o balanço do dia na tabela de sinais vitais em
// UMA COLUNA SÓ: UM NÚMERO
// que alguém digita. Isso serve para enfermaria. Não serve para UTI, por
// três motivos:
//
//   1. Não dá para auditar. "−1.250 mL" não diz de onde veio, e quando o
//      médico pergunta "quanto desse déficit é diurese e quanto é dreno?",
//      a resposta é abrir o papel.
//   2. Não fecha o plantão. A conta da UTI é POR TURNO, e o turno que vira
//      às 19h tem de entregar a soma dele, não a do dia inteiro.
//   3. 🔴 NÃO ACUMULA. E o número que mata na UTI é o ACUMULADO: o
//      paciente que fecha +800 mL por dia durante seis dias está +4,8 L, e
//      cada dia isolado parecia aceitável. Hiper-hidratação em séptico tem
//      mortalidade associada, e nenhum dia individual a mostra.
//
// ── O QUE ESTE MOTOR FAZ ────────────────────────────────────
//
// Soma lançamentos ITEMIZADOS (append-only: nada é editado, correção entra
// como novo lançamento) e devolve as três contas — turno, 24 h e acumulado
// desde a admissão — além da diurese em mL/kg/h, que é o número que diz
// rim, não o volume absoluto.
//
// ── A REGRA DE SEMPRE ───────────────────────────────────────
//
// 🔴 PLANTÃO SEM LANÇAMENTO NÃO É BALANÇO ZERO. Balanço zero é entrada
// igual à saída, que é um achado clínico. Plantão em branco é plantão em
// branco, e o acumulado tem de dizer quantos turnos estão furados — senão
// o paciente "está equilibrado" porque ninguém anotou.
//
// Sem rede, sem React.
// ═══════════════════════════════════════════════════════════

/** Vias de ENTRADA, na ordem em que a beira do leito as lança. */
export const VIAS_ENTRADA = [
  { chave: "soro",         rotulo: "Soro / hidratação venosa" },
  { chave: "medicacao",    rotulo: "Medicação diluída" },
  { chave: "dieta_enteral",rotulo: "Dieta enteral" },
  { chave: "dieta_oral",   rotulo: "Dieta oral / água" },
  { chave: "npt",          rotulo: "Nutrição parenteral" },
  { chave: "hemoderivado", rotulo: "Hemoderivado" },
  { chave: "expansao",     rotulo: "Expansão / bolus" },
  { chave: "outra_entrada",rotulo: "Outra entrada" },
];

/** Vias de SAÍDA. `estimada` marca o que NÃO é medido. */
export const VIAS_SAIDA = [
  { chave: "diurese",      rotulo: "Diurese" },
  { chave: "dreno",        rotulo: "Dreno", pedeSitio: true },
  { chave: "sng",          rotulo: "SNG aberta / resíduo gástrico" },
  { chave: "vomito",       rotulo: "Vômito" },
  { chave: "evacuacao",    rotulo: "Evacuação líquida" },
  { chave: "sangramento",  rotulo: "Sangramento" },
  { chave: "ultrafiltracao",rotulo: "Ultrafiltração (diálise)" },
  // 🔴 PERDA INSENSÍVEL É ESTIMATIVA, não medida: ~0,5 mL/kg/h, e sobe com
  // febre e com taquipneia. Entra no balanço porque ignorá-la erra mais do
  // que estimá-la — mas a tela marca como estimada, para ninguém defender
  // conduta com a casa decimal dela.
  { chave: "insensivel",   rotulo: "Perda insensível (estimada)", estimada: true },
  { chave: "outra_saida",  rotulo: "Outra saída" },
];

export const VIAS = {};
for (const v of VIAS_ENTRADA) VIAS[v.chave] = { ...v, sentido: "entrada" };
for (const v of VIAS_SAIDA)   VIAS[v.chave] = { ...v, sentido: "saida" };

/**
 * Os turnos do plantão. 🔴 O NOTURNO ATRAVESSA A MEIA-NOITE, e é por isso
 * que `turnoDe` não pode ser um `if` de hora: o lançamento das 02h da
 * madrugada de terça pertence ao plantão que começou segunda às 19h.
 * Errar isso faz o turno da noite "não ter lançado nada" e o da manhã
 * receber o dobro.
 */
export const TURNOS = [
  { chave: "manha", rotulo: "Manhã", de: 7,  ate: 13 },
  { chave: "tarde", rotulo: "Tarde", de: 13, ate: 19 },
  { chave: "noite", rotulo: "Noite", de: 19, ate: 7  },   // vira o dia
];

/**
 * Turno e DIA DE PLANTÃO de um instante.
 *
 * Devolve `{ turno, diaPlantao }`. Entre a meia-noite e as 07h, o dia de
 * plantão é o DIA ANTERIOR — é o plantão da noite que ainda está correndo.
 */
export function turnoDe(momento) {
  if (!momento) return { turno: null, diaPlantao: null };
  const d = new Date(momento);
  if (Number.isNaN(d.getTime())) return { turno: null, diaPlantao: null };
  const h = d.getHours();
  const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (h >= 7 && h < 13)  return { turno: "manha", diaPlantao: dia };
  if (h >= 13 && h < 19) return { turno: "tarde", diaPlantao: dia };
  if (h >= 19)           return { turno: "noite", diaPlantao: dia };
  // 00h–07h: ainda é o plantão noturno de ontem.
  const ontem = new Date(d.getTime());
  ontem.setDate(ontem.getDate() - 1);
  return {
    turno: "noite",
    diaPlantao: `${ontem.getFullYear()}-${String(ontem.getMonth() + 1).padStart(2, "0")}-${String(ontem.getDate()).padStart(2, "0")}`,
  };
}

// 🔴 O PRIMEIRO GUARDA PRECISA SER O DO VAZIO, não o do número.
// `Number(null)` e `Number("")` são 0, que é finito e não é negativo — a
// versão sem esta linha aceitava campo em branco como "lançou zero mL", e
// um plantão de campos vazios passava por plantão preenchido com balanço
// zero. É o mesmo buraco que `taxa()` documenta em util/formato.js, e o
// teste "sem diurese lançada é null, não zero" o pegou aqui.
//
// Zero DIGITADO continua valendo: "dreno 0 mL hoje" é uma medida.
const ml = v => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * Soma um conjunto de lançamentos.
 *
 * Devolve `{ entradas, saidas, balanco, porVia, estimado, lancamentos }`.
 * `balanco` é null quando NÃO HÁ lançamento nenhum — nunca zero.
 * `estimado` diz quanto da saída é perda insensível, para a conversa poder
 * separar o que foi medido do que foi calculado.
 */
export function somar(lancamentos) {
  const linhas = (lancamentos || []).filter(l => l && ml(l.volume_ml) != null && VIAS[l.via]);
  if (linhas.length === 0) {
    return { entradas: null, saidas: null, balanco: null, porVia: {}, estimado: 0, lancamentos: 0, vazio: true };
  }
  let entradas = 0, saidas = 0, estimado = 0;
  const porVia = {};
  for (const l of linhas) {
    const v = ml(l.volume_ml);
    const via = VIAS[l.via];
    porVia[l.via] = (porVia[l.via] || 0) + v;
    if (via.sentido === "entrada") entradas += v;
    else { saidas += v; if (via.estimada) estimado += v; }
  }
  return { entradas, saidas, balanco: entradas - saidas, porVia, estimado, lancamentos: linhas.length, vazio: false };
}

/**
 * O balanço por TURNO de um dia de plantão — a conta que fecha o plantão.
 *
 * Devolve os três turnos SEMPRE, inclusive os vazios, com `vazio: true`.
 * Omitir o turno em branco esconderia exatamente o que precisa aparecer.
 */
export function porTurno(lancamentos, diaPlantao) {
  const baldes = { manha: [], tarde: [], noite: [] };
  for (const l of lancamentos || []) {
    const { turno, diaPlantao: d } = turnoDe(l?.momento);
    if (turno && d === diaPlantao) baldes[turno].push(l);
  }
  return TURNOS.map(t => ({ ...t, ...somar(baldes[t.chave]) }));
}

/**
 * Balanço de 24 h de um dia de plantão, com a conta de turnos furados.
 */
export function de24h(lancamentos, diaPlantao) {
  const turnos = porTurno(lancamentos, diaPlantao);
  const todos = turnos.flatMap(t => t.lancamentos > 0 ? [t] : []);
  const total = somar((lancamentos || []).filter(l => turnoDe(l?.momento).diaPlantao === diaPlantao));
  return {
    diaPlantao, turnos, ...total,
    turnosVazios: turnos.filter(t => t.vazio).map(t => t.rotulo),
    turnosPreenchidos: todos.length,
    confiavel: todos.length === TURNOS.length,
  };
}

/**
 * 🔴 O ACUMULADO — o número que a UTI tem de olhar e quase nunca olha.
 *
 * Dia a dia desde a admissão, com a soma corrente. Um paciente que fecha
 * +800 mL por dia parece bem em qualquer dia isolado e está +4,8 L no
 * sexto. `turnosFurados` conta os plantões em branco de todo o período:
 * é o quanto deste acumulado é chute.
 */
export function acumulado(lancamentos, dias) {
  const linha = [];
  let corrente = 0, furados = 0, diasComDado = 0;
  for (const d of dias || []) {
    const dia = de24h(lancamentos, d);
    furados += dia.turnosVazios.length;
    if (dia.balanco != null) { corrente += dia.balanco; diasComDado++; }
    linha.push({
      dia: d,
      balanco: dia.balanco,
      entradas: dia.entradas,
      saidas: dia.saidas,
      acumulado: diasComDado > 0 ? corrente : null,
      turnosVazios: dia.turnosVazios,
      confiavel: dia.confiavel,
    });
  }
  return {
    linha,
    total: diasComDado > 0 ? corrente : null,
    diasComDado,
    diasPedidos: (dias || []).length,
    turnosFurados: furados,
    confiavel: furados === 0 && diasComDado === (dias || []).length,
  };
}

/**
 * DIURESE EM mL/kg/h — o número que fala de rim.
 *
 * 1.200 mL em 24 h é bom num paciente de 50 kg (1,0 mL/kg/h) e é oligúria
 * num de 110 kg (0,45). O volume absoluto, que é o que a enfermaria anota,
 * não distingue os dois.
 *
 * Cortes do KDIGO: < 0,5 mL/kg/h por 6 h é oligúria; < 0,3 por 24 h ou
 * anúria por 12 h é o estágio 3.
 */
export function diureseHoraria(volumeMl, pesoKg, horas = 24) {
  const v = ml(volumeMl), p = Number(pesoKg), h = Number(horas);
  if (v == null || !Number.isFinite(p) || p <= 0 || !Number.isFinite(h) || h <= 0) {
    return {
      valor: null, classificacao: null,
      porQue: v == null ? "Diurese não lançada." : "Falta o peso do paciente — sem peso, mL/kg/h não existe.",
    };
  }
  const taxa = v / p / h;
  const r = Math.round(taxa * 100) / 100;
  let classificacao = "normal", nivel = "verde";
  if (taxa < 0.3)      { classificacao = "oligúria grave"; nivel = "vermelho"; }
  else if (taxa < 0.5) { classificacao = "oligúria";       nivel = "laranja"; }
  else if (taxa > 3)   { classificacao = "poliúria";       nivel = "amarelo"; }
  return { valor: r, classificacao, nivel, porQue: `${v} mL em ${h} h para ${p} kg.` };
}

/**
 * Perda insensível ESTIMADA — ~0,5 mL/kg/h, mais 10% por grau acima de 37 °C.
 *
 * ⚠️ Devolve sempre marcada como estimativa. A tela que apagar essa marca
 * transforma um chute fundamentado em medida, e é assim que alguém
 * justifica suspender volume com base na terceira casa decimal.
 */
export function insensivelEstimada(pesoKg, horas = 24, tempMax = null) {
  const p = Number(pesoKg), h = Number(horas);
  if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(h) || h <= 0) {
    return { valor: null, estimada: true, porQue: "Sem peso não há estimativa de perda insensível." };
  }
  let base = 0.5 * p * h;
  const t = Number(tempMax);
  let acrescimo = 0;
  if (Number.isFinite(t) && t > 37) {
    acrescimo = base * 0.1 * (t - 37);
    base += acrescimo;
  }
  return {
    valor: Math.round(base),
    estimada: true,
    acrescimoFebre: Math.round(acrescimo),
    porQue: `0,5 mL/kg/h × ${p} kg × ${h} h${acrescimo ? `, +10% por grau acima de 37 °C (Tmáx ${t} °C)` : ""}. ESTIMATIVA, não medida.`,
  };
}
