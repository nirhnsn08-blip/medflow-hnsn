// ═══════════════════════════════════════════════════════════
// GRÁFICO DE TENDÊNCIA DOS SINAIS VITAIS — a regra
//
// No Tasy o item "Sinais vitais" do prontuário mostra a tabela e o gráfico.
// Aqui a tabela já existia (a "Série"); isto monta o gráfico a partir dos
// MESMOS registros (`serieSinaisVitais`, correções já aplicadas). Não há
// dado novo nem SQL.
//
// Puro: `GraficoSinais.jsx` só desenha. Tudo que pode mentir mora aqui e
// tem teste — recortar o período, montar os pontos, achar os buracos,
// pintar as faixas.
//
// 🔴 A REGRA QUE MAIS IMPORTA: aferição sem um parâmetro é BURACO.
// `Number(null)` é 0, e um 0 de SpO₂ desenhado no gráfico é uma parada
// cardíaca que não aconteceu; ligar o ponto de antes ao de depois é um
// valor que ninguém mediu. O ponto ausente vai como `null`, e a linha
// INTERROMPE (`connectNulls` desligado na tela).
// ═══════════════════════════════════════════════════════════

import { FAIXAS_NEWS, NIVEIS_NEWS, scoreAlertaPrecoce, emOxigenio } from "../clinico/prontuario.js";
import { fmtDataBR } from "../util/datas.js";

const HORA_MS = 3600000;

/**
 * Os períodos, sempre RELATIVOS A AGORA — "as últimas 24 h", não "o dia
 * de ontem". É a pergunta da passagem de plantão: como ele veio até aqui.
 */
export const PERIODOS = Object.freeze([
  { id: "24h", rotulo: "24 h", horas: 24, frase: "nas últimas 24 h" },
  { id: "72h", rotulo: "72 h", horas: 72, frase: "nas últimas 72 h" },
  { id: "7d", rotulo: "7 dias", horas: 168, frase: "nos últimos 7 dias" },
  { id: "internacao", rotulo: "Internação toda", horas: null },
]);

/**
 * 72 h abre: com aferição de 6/6 h, 24 h são quatro pontos — pouco para
 * enxergar tendência. Quem quer o plantão escolhe 24 h.
 */
export const PERIODO_PADRAO = "72h";

/**
 * Os painéis, um por parâmetro, empilhados com o MESMO eixo de tempo.
 *
 * Um gráfico só com seis escalas (FC em 60–140, temperatura em 35–40,
 * NEWS em 0–20) achata alguém: a febre vira uma linha reta. Empilhar
 * mantém cada parâmetro legível e o tempo alinhado — a febre das 14h fica
 * exatamente em cima da taquicardia das 14h.
 *
 * A ordem é a do formulário de aferição (PA, FC, FR, Temp, SpO₂), para a
 * enfermagem achar no gráfico onde acabou de digitar. O NEWS vai por
 * último: ele é a soma do que está em cima.
 *
 * `faixas`: de onde vem o fundo colorido. Só existe onde o NEWS pontua o
 * parâmetro — a diastólica e a PAM não pontuam, e não ganham faixa
 * inventada; o fundo do painel da PA é o da SISTÓLICA, e a legenda diz.
 * `opcional`: a série só aparece se houver ao menos um valor (a PAM não
 * tem campo no formulário; aparece quando alguém a gravou).
 * `amplitude`: o MENOR intervalo que o eixo Y mostra. É escala de
 * desenho, não faixa clínica — impede que uma FC entre 79 e 81 encha o
 * painel e a oscilação de 2 bpm pareça crise.
 */
export const PAINEIS = Object.freeze([
  { id: "pa", titulo: "PA", unidade: "mmHg", faixas: "pa_sist", amplitude: 60, notaFaixa: "fundo: faixas da sistólica",
    series: [
      { chave: "pa_sist", rotulo: "Sistólica", cor: "#3b82f6" },
      { chave: "pa_diast", rotulo: "Diastólica", cor: "#60a5fa", tracejada: true },
      { chave: "pam", rotulo: "PAM", cor: "#a78bfa", opcional: true },
    ] },
  { id: "fc", titulo: "FC", unidade: "bpm", faixas: "fc", amplitude: 40, series: [{ chave: "fc", rotulo: "FC", cor: "#f43f5e" }] },
  { id: "fr", titulo: "FR", unidade: "irpm", faixas: "fr", amplitude: 15, series: [{ chave: "fr", rotulo: "FR", cor: "#14b8a6" }] },
  { id: "temp", titulo: "Temperatura", unidade: "°C", faixas: "temp", amplitude: 2, series: [{ chave: "temp", rotulo: "Temp", cor: "#f59e0b" }] },
  { id: "spo2", titulo: "SpO₂", unidade: "%", faixas: "spo2", amplitude: 10, teto: 100, marcaO2: true, series: [{ chave: "spo2", rotulo: "SpO₂", cor: "#0ea5e9" }] },
  { id: "news", titulo: "NEWS", unidade: "pontos", faixas: "news", series: [{ chave: "news", rotulo: "NEWS", cor: "#e11d48" }] },
]);

/** As cores do fundo, por pontos do NEWS (0 a 3). Fracas: o dado é a linha. */
export const COR_DO_GRAU = Object.freeze(["#22c55e", "#eab308", "#f97316", "#ef4444"]);

// ── LEITURA DOS VALORES ─────────────────────────────────────

/**
 * Valor de parâmetro → número, ou `null` se não foi aferido.
 *
 * 🔴 `Number(null)` e `Number("")` são 0. A linha que volta do banco traz
 * TODAS as colunas, com `null` nas que ninguém mediu — sem esta guarda,
 * cada aferição só de PA desenharia FR 0, SpO₂ 0 e temperatura 0.
 */
export function valorNumerico(v) {
  if (v == null || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** O instante da aferição em ms, ou `null` se não há data legível. */
export function instanteDaAfericao(s) {
  const t = new Date(s?.aferido_em || s?.criado_em).getTime();
  return Number.isFinite(t) ? t : null;
}

// ── PERÍODO ─────────────────────────────────────────────────

/**
 * A janela do período escolhido: `{ inicio, fim }` em ms, ou `null` quando
 * não há como definir uma ("internação toda" sem admissão nem aferição).
 *
 * ⚠️ O FIM É AGORA, OU A ÚLTIMA AFERIÇÃO SE ELA FOR DEPOIS. O horário vem
 * do relógio de quem registrou (`registrarSinais` usa `new Date()` do
 * navegador); uma máquina dois minutos adiantada gravaria a aferição "no
 * futuro", e um corte em `agora` a faria sumir do gráfico — justamente a
 * mais recente.
 *
 * ⚠️ "Internação toda" começa na MENOR data entre a admissão e a primeira
 * aferição: a série já é do episódio, e uma aferição carimbada antes da
 * admissão (ex.: veio do PS) não pode sumir do período que se chama "toda".
 */
export function janelaDoPeriodo(periodoId, { agora = new Date(), episodio = null, serie = [] } = {}) {
  const periodo = PERIODOS.find(p => p.id === periodoId) || PERIODOS.find(p => p.id === PERIODO_PADRAO);
  const tAgora = new Date(agora).getTime();
  const instantes = (serie || []).map(instanteDaAfericao).filter(t => t != null);
  const ultima = instantes.length ? Math.max(...instantes) : null;
  const fim = ultima != null && ultima > tAgora ? ultima : tAgora;

  if (periodo.horas != null) return { inicio: tAgora - periodo.horas * HORA_MS, fim, periodo };

  const admissao = new Date(episodio?.admissao_em).getTime();
  const candidatos = [Number.isFinite(admissao) ? admissao : null, instantes.length ? Math.min(...instantes) : null]
    .filter(t => t != null);
  if (!candidatos.length) return null;
  return { inicio: Math.min(...candidatos), fim, periodo };
}

/** As aferições dentro da janela. Sem janela, nenhuma. */
export function recortarPeriodo(serie, janela) {
  if (!janela) return [];
  return (serie || []).filter(s => {
    const t = instanteDaAfericao(s);
    return t != null && t >= janela.inicio && t <= janela.fim;
  });
}

/** "nas últimas 72 h" / "desde a admissão (01/12 08:00)". Para o estado vazio. */
export function descricaoDoPeriodo(janela) {
  if (!janela) return "nesta internação";
  if (janela.periodo.horas != null) return janela.periodo.frase;
  return `desde ${dataHoraCurta(janela.inicio)}`;
}

// ── PONTOS ──────────────────────────────────────────────────

/**
 * Um ponto por aferição, na ordem do tempo. Parâmetro não aferido = `null`.
 *
 * O NEWS de cada ponto é RECALCULADO (`scoreAlertaPrecoce`), não o carimbo
 * `score_alerta` — é a mesma escolha da lista "Série" logo abaixo: uma
 * correção na fórmula vale para trás, e o gráfico e a lista não podem
 * discordar sobre a mesma aferição. NEWS que não fecha (menos de três
 * parâmetros) também é buraco.
 */
export function montarPontos(afericoes) {
  return (afericoes || [])
    .map(s => {
      const t = instanteDaAfericao(s);
      if (t == null) return null;
      const n = scoreAlertaPrecoce(s);
      return {
        id: s.id ?? null,
        t,
        pa_sist: valorNumerico(s.pa_sist),
        pa_diast: valorNumerico(s.pa_diast),
        pam: valorNumerico(s.pam),
        fc: valorNumerico(s.fc),
        fr: valorNumerico(s.fr),
        temp: valorNumerico(s.temp),
        spo2: valorNumerico(s.spo2),
        news: n ? n.score : null,
        newsNivel: n ? n.nivel : null,
        o2: emOxigenio(s),
        o2Dispositivo: s.o2_dispositivo || null,
        o2Fluxo: valorNumerico(s.o2_fluxo),
        quem: s.profissional_nome || s.usuario || null,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.t - b.t);
}

/**
 * Os buracos de um parâmetro no período: em quantas aferições ele veio e
 * em quantas faltou. A tela diz isso em texto — a linha interrompida
 * sozinha é fácil de não notar.
 */
export function lacunasDoParametro(pontos, chave) {
  const lista = pontos || [];
  const aferidas = lista.filter(p => p[chave] != null).length;
  return { total: lista.length, aferidas, faltando: lista.length - aferidas };
}

/**
 * As séries do painel que vão para a tela: as obrigatórias sempre, a
 * opcional (PAM) só se alguém a gravou no período.
 */
export function seriesVisiveis(painel, pontos) {
  return painel.series.filter(s => !s.opcional || lacunasDoParametro(pontos, s.chave).aferidas > 0);
}

/** O painel tem ALGUM valor no período? Sem nenhum, a tela diz — não desenha eixo vazio. */
export function painelTemDado(painel, pontos) {
  return painel.series.some(s => lacunasDoParametro(pontos, s.chave).aferidas > 0);
}

// ── FAIXAS (o fundo) ────────────────────────────────────────

const arred = x => Math.round(x * 1e6) / 1e6;

/**
 * O eixo inteiro do parâmetro em segmentos contíguos `{ de, ate, grau }`,
 * de −∞ a +∞, a partir de `FAIXAS_NEWS` — as mesmas faixas que pontuam.
 *
 * As faixas do NEWS são de valores inteiros (ou de décimo, na
 * temperatura): FC 51–90 e 91–110. Desenhadas como estão, sobraria uma
 * lista de 1 bpm entre elas pintada de "3 pontos". A fronteira vai para o
 * MEIO do vão (90,5) — é só onde a cor troca na tela; quem pontua continua
 * sendo `pontosNews`, com as faixas originais. O que fica abaixo da menor
 * e acima da maior é 3, como no escore.
 */
export function faixasDeFundo(chave) {
  if (chave === "news") return faixasDoNivelNews();
  const faixas = FAIXAS_NEWS[chave];
  if (!faixas) return [];
  const ord = [...faixas].sort((a, b) => a[0] - b[0]);
  const vaos = [];
  for (let i = 1; i < ord.length; i++) vaos.push(arred(ord[i][0] - ord[i - 1][1]));
  const passo = Math.min(...vaos.filter(v => v > 0), Infinity);
  const meio = Number.isFinite(passo) ? passo / 2 : 0;

  const segs = [];
  let cursor = arred(ord[0][0] - meio);
  segs.push({ de: -Infinity, ate: cursor, grau: 3 });
  ord.forEach(([min, max, pts], i) => {
    const prox = ord[i + 1];
    const de = arred(min - meio);
    // Vão maior que o passo: o que não está em faixa nenhuma vale 3.
    if (de > cursor) segs.push({ de: cursor, ate: de, grau: 3 });
    const ate = prox && arred(prox[0] - max) <= passo ? arred((max + prox[0]) / 2) : arred(max + meio);
    segs.push({ de: Math.max(de, cursor), ate, grau: pts });
    cursor = ate;
  });
  segs.push({ de: cursor, ate: Infinity, grau: 3 });
  return segs;
}

/**
 * O fundo do painel do NEWS: os níveis do escore TOTAL (`NIVEIS_NEWS`,
 * os mesmos de `scoreAlertaPrecoce`). Normal / baixo / médio / alto viram
 * os graus 0 / 1 / 2 / 3 de cor.
 */
function faixasDoNivelNews() {
  const grau = { normal: 0, baixo: 1, medio: 2, alto: 3 };
  const cortes = [...NIVEIS_NEWS].sort((a, b) => a[0] - b[0]);   // 0, 1, 5, 7
  return cortes.map(([min, nivel], i) => ({
    de: i === 0 ? -Infinity : min - 0.5,
    ate: cortes[i + 1] ? cortes[i + 1][0] - 0.5 : Infinity,
    grau: grau[nivel],
    nivel,
  }));
}

// ── ESCALAS ─────────────────────────────────────────────────

/**
 * O domínio Y do painel: os valores do período com folga, nunca mais
 * estreito que `amplitude`. Todo valor aferido fica DENTRO — ponto
 * cortado pela borda é aferição escondida.
 *
 * ⚠️ Não é "sempre mostrar a faixa normal inteira": a normal da sistólica
 * vai de 111 a 219, e com ela dentro uma PA 120/80 viraria uma linha
 * espremida no pé do painel.
 */
export function dominioY(painel, pontos) {
  const valores = [];
  for (const s of painel.series) for (const p of pontos || []) if (p[s.chave] != null) valores.push(p[s.chave]);
  if (painel.faixas === "news") {
    const max = valores.length ? Math.max(...valores) : 0;
    return [0, Math.max(8, Math.ceil(max) + 1)];
  }
  if (!valores.length) return [0, 1];
  let min = Math.min(...valores);
  let max = Math.max(...valores);
  const falta = (painel.amplitude || 0) - (max - min);
  if (falta > 0) { min -= falta / 2; max += falta / 2; }
  else { const folga = (max - min) * 0.1; min -= folga; max += folga; }
  // SpO₂ acima de 100 não existe: o que sobraria em cima desce para baixo.
  if (painel.teto != null && max > painel.teto) {
    min -= max - painel.teto; max = painel.teto;
    min = Math.min(min, Math.min(...valores));
  }
  const passo = painel.faixas === "temp" ? 0.5 : 5;
  min = Math.floor(arred(min / passo)) * passo;
  max = Math.ceil(arred(max / passo)) * passo;
  if (painel.teto != null) max = Math.min(max, Math.max(painel.teto, Math.max(...valores)));
  return [arred(min), arred(max)];
}

/** Recorta os segmentos de fundo ao domínio visível (−∞ não se desenha). */
export function faixasNoDominio(chave, [ymin, ymax]) {
  return faixasDeFundo(chave)
    .map(f => ({ ...f, de: Math.max(f.de, ymin), ate: Math.min(f.ate, ymax) }))
    .filter(f => f.ate > f.de);
}

// ── TEMPO (horário LOCAL; o banco grava UTC) ────────────────

const dois = n => String(n).padStart(2, "0");

/** "14:30" no relógio local. */
export function horaLocal(t) {
  const d = new Date(t);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** "06/12 22:30" no relógio local. */
export function dataHoraCurta(t) {
  const d = new Date(t);
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)} ${horaLocal(t)}`;
}

/** "06/12/2026 22:30" — o do balão, com ano (a internação longa cruza o ano). */
export function dataHoraCompleta(t) {
  return `${fmtDataBR(new Date(t).toISOString())} ${horaLocal(t)}`;
}

const PASSOS_H = [1, 2, 3, 4, 6, 12, 24, 48, 72, 168, 336, 720];

/**
 * As marcas do eixo do tempo, em horas REDONDAS do relógio local (00, 06,
 * 12, 18…), no máximo `maximo` delas. Deixado ao recharts, o eixo numérico
 * escolhe instantes "redondos" em milissegundos — 13:47, 21:07 — que não
 * casam com nenhum horário de aferição.
 */
export function marcasDoTempo(inicio, fim, maximo = 8) {
  const span = fim - inicio;
  if (!(span > 0)) return { marcas: [], passo: 1 };
  const passo = PASSOS_H.find(h => span / (h * HORA_MS) <= maximo) || PASSOS_H[PASSOS_H.length - 1];
  const d = new Date(inicio);
  if (passo < 24) {
    d.setMinutes(0, 0, 0);
    while (d.getTime() < inicio || d.getHours() % passo !== 0) d.setHours(d.getHours() + 1);
  } else {
    d.setHours(0, 0, 0, 0);
    if (d.getTime() < inicio) d.setDate(d.getDate() + 1);
  }
  const marcas = [];
  while (d.getTime() <= fim) {
    marcas.push(d.getTime());
    if (passo < 24) d.setHours(d.getHours() + passo);
    else d.setDate(d.getDate() + passo / 24);
  }
  return { marcas, passo };
}

/** O rótulo de cada marca: só a hora até 24 h; com o dia acima disso. */
export function rotuloDaMarca(t, passoH) {
  if (passoH >= 24) return dataHoraCurta(t).slice(0, 5);
  const d = new Date(t);
  // À meia-noite a hora sozinha não diz QUAL dia começou.
  if (d.getHours() === 0 || passoH >= 6) return dataHoraCurta(t).replace(":00", "h");
  return horaLocal(t);
}
