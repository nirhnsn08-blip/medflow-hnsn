// ═══════════════════════════════════════════════════════════
// INDICADORES OBRIGATÓRIOS DA UTI — IN 4/2010 (ANVISA)
//
// A Instrução Normativa 4/2010, que acompanha a RDC 7/2010, lista os
// indicadores que toda UTI precisa monitorar MENSALMENTE. São nove, e seis
// deles dependem de uma única coisa que quase nenhum serviço conta direito:
// DISPOSITIVO-DIA.
//
// ── POR QUE ESTE ARQUIVO EXISTE ─────────────────────────────
//
// No Tasy e no MV (e na planilha que a maioria dos hospitais usa de
// verdade), o indicador é um RELATÓRIO montado no fim do mês: alguém abre a
// tela, escolhe o período e o sistema conta o que achar. O denominador
// — quantos dias de ventilador, de cateter central, de sonda vesical — sai
// de uma consulta que ninguém audita.
//
// 🔴 E AÍ MORA A MENTIRA. Dia em que ninguém preencheu o checklist não é
// "dia sem dispositivo": é dia que não se sabe. Contado como zero, ele
// ENCOLHE o denominador — e a densidade de incidência, que é
// "infecções ÷ dispositivo-dia × 1000", SOBE sem que infecção nenhuma
// tenha acontecido. O serviço parece pior do que é, investiga o que não
// existe, e o número que deveria guiar a CCIH guia para o lugar errado.
//
// Na direção oposta é pior ainda: a TAXA DE UTILIZAÇÃO cai, e taxa de
// utilização baixa é lida como "estamos retirando dispositivo cedo", que é
// exatamente o oposto do que aconteceu.
//
// ── O QUE ESTE MOTOR FAZ DIFERENTE ──────────────────────────
//
// 1. O DENOMINADOR VEM DA ADMISSÃO, NÃO DO CHECKLIST. Paciente-dia é
//    presença no leito, que o censo sabe sem ninguém preencher nada.
// 2. O NUMERADOR VEM DO CHECKLIST, e o que falta é contado como DIA CEGO —
//    nunca como dia sem dispositivo.
// 3. TODO indicador devolve `diasCegos` e `cobertura` junto com o valor, e
//    `confiavel` só é verdadeiro quando não há buraco nenhum.
//
// É o mesmo princípio da Torre de Comando: número sem leitura não é zero.
// Aqui ele custa mais caro, porque o número vai para a vigilância sanitária.
//
// Sem rede, sem React: tudo entra por parâmetro.
// ═══════════════════════════════════════════════════════════

import { taxa } from "../util/formato.js";

/** Os três dispositivos que a IN 4/2010 cobra, com o nome que a norma usa. */
export const DISPOSITIVOS = {
  vm:  { chave: "vm",  nome: "Ventilação mecânica", infeccao: "PAV",  rotuloInfeccao: "Pneumonia associada à ventilação" },
  cvc: { chave: "cvc", nome: "Cateter venoso central", infeccao: "IPCS", rotuloInfeccao: "Infecção primária de corrente sanguínea" },
  svd: { chave: "svd", nome: "Cateter vesical de demora", infeccao: "ITU", rotuloInfeccao: "Infecção do trato urinário" },
};

export const ORDEM_DISPOSITIVOS = ["vm", "cvc", "svd"];

/** Um dia civil somado de `n` dias, em string pura (sem round-trip por Date). */
export function somarDias(dia, n) {
  if (!dia) return null;
  const [a, m, d] = String(dia).slice(0, 10).split("-").map(Number);
  if (!a || !m || !d) return null;
  const t = new Date(Date.UTC(a, m - 1, d));
  t.setUTCDate(t.getUTCDate() + n);
  // 🔴 Montado a partir dos componentes UTC, e NÃO por
  // `toISOString().slice(0, 10)`. Aqui o atalho seria seguro — a aritmética
  // toda acontece em UTC —, mas o padrão em si é proibido no projeto, e com
  // razão: a mesma linha copiada para um `Date` em hora local devolve o dia
  // ANTERIOR no Brasil, que é o bug que já escreveu dado no dia errado. O
  // guarda de dia civil varre o TEXTO, não a intenção, e é exatamente isso
  // que o mantém útil — um guarda que aceita exceções para o caso de hoje
  // não pega o caso de amanhã.
  const mm = String(t.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(t.getUTCDate()).padStart(2, "0");
  return `${t.getUTCFullYear()}-${mm}-${dd}`;
}

/** O dia civil de um carimbo `timestamptz` ou de uma data já pura. */
export function diaDe(valor) {
  if (!valor) return null;
  const s = String(valor);
  // Data pura (`date` do Postgres) já vem certa: não passa por Date, que a
  // interpretaria como meia-noite UTC e devolveria o dia anterior no Brasil.
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * PACIENTE-DIA do período — o denominador de tudo.
 *
 * 🔴 VEM DA ADMISSÃO, de propósito. É a única parte da conta que não depende
 * de ninguém lembrar de preencher: se há paciente no leito, há paciente-dia.
 *
 * ⚠️ A CONVENÇÃO DE CONTAGEM IMPORTA e não é óbvia. Conta-se o dia da
 * ADMISSÃO e NÃO se conta o dia da ALTA — é a convenção dos Critérios
 * Nacionais de IRAS. Quem conta os dois pontas infla o denominador em 1 dia
 * por paciente, e numa UTI de 10 leitos com permanência média de 5 dias isso
 * é 20% de erro para baixo em toda densidade de incidência.
 *
 * Internação e alta no MESMO dia contam 1 — o paciente esteve lá.
 */
export function pacienteDias(admissoes, de, ate) {
  let total = 0;
  const porDia = {};
  for (const a of admissoes || []) {
    const entrada = diaDe(a?.admissao_em);
    if (!entrada) continue;
    const saida = diaDe(a?.alta_em);              // null = ainda internado
    const ini = entrada > de ? entrada : de;
    // Sem alta, conta até o fim da janela. Com alta, o dia da alta não conta
    // — salvo quando entrou e saiu no mesmo dia.
    let fim = saida ? somarDias(saida, -1) : ate;
    if (saida && saida === entrada) fim = entrada;
    if (fim > ate) fim = ate;
    for (let d = ini; d && d <= fim; d = somarDias(d, 1)) {
      total++;
      porDia[d] = (porDia[d] || 0) + 1;
    }
  }
  return { total, porDia };
}

/**
 * DISPOSITIVO-DIA e DIA CEGO, lado a lado.
 *
 * Varre os paciente-dias do período e, para cada um, procura o registro
 * diário correspondente. Três desfechos, e os três importam:
 *
 *   · registro existe e marca o dispositivo  → dispositivo-dia
 *   · registro existe e não marca            → dia sem o dispositivo
 *   · registro NÃO existe                    → DIA CEGO
 *
 * 🔴 O terceiro nunca vira o segundo. É a regra inteira deste arquivo.
 */
export function dispositivoDias(admissoes, dias, de, ate) {
  const porChave = {};
  for (const d of dias || []) {
    const dia = diaDe(d?.dia ?? d?.data);
    const pront = d?.prontuario;
    if (dia && pront) porChave[`${pront}|${dia}`] = d;
  }

  const conta = { cegos: 0, registrados: 0, total: 0 };
  for (const k of ORDEM_DISPOSITIVOS) conta[k] = 0;

  for (const a of admissoes || []) {
    const pront = a?.prontuario;
    const entrada = diaDe(a?.admissao_em);
    if (!pront || !entrada) continue;
    const saida = diaDe(a?.alta_em);
    const ini = entrada > de ? entrada : de;
    let fim = saida ? somarDias(saida, -1) : ate;
    if (saida && saida === entrada) fim = entrada;
    if (fim > ate) fim = ate;

    for (let d = ini; d && d <= fim; d = somarDias(d, 1)) {
      conta.total++;
      const reg = porChave[`${pront}|${d}`];
      if (!reg) { conta.cegos++; continue; }
      conta.registrados++;
      for (const k of ORDEM_DISPOSITIVOS) if (reg[k] === true) conta[k]++;
    }
  }
  return conta;
}

/**
 * Um indicador pronto para a tela, com a honestidade embutida.
 *
 * `valor` é null quando não dá para calcular — nunca zero. `confiavel` é
 * falso enquanto houver um único dia cego, porque o leitor precisa saber
 * que o numerador está incompleto ANTES de comparar com o mês passado.
 */
function indicador({ nome, norma, numerador, denominador, fator, unidade, cegos, totalDias, nota = null }) {
  const valor = taxa(numerador, denominador, fator);
  const cobertura = totalDias > 0 ? (totalDias - cegos) / totalDias : null;
  return {
    nome, norma, numerador, denominador, valor, unidade,
    diasCegos: cegos,
    cobertura,
    confiavel: cegos === 0 && valor != null,
    nota,
  };
}

/**
 * Os NOVE indicadores da IN 4/2010, calculados de uma vez.
 *
 * `infeccoes` são os casos do SCIH já filtrados para a UTI e para o período,
 * com `tipo` em PAV | IPCS | ITU — o módulo SCIH é quem decide o que é
 * infecção, e esta tela MOSTRA o número dele. Calcular um segundo aqui daria
 * dois números oficiais diferentes para a mesma pergunta.
 */
export function indicadoresDoPeriodo({ admissoes = [], dias = [], infeccoes = [], de, ate }) {
  const pac = pacienteDias(admissoes, de, ate);
  const disp = dispositivoDias(admissoes, dias, de, ate);

  const saidas = (admissoes || []).filter(a => {
    const s = diaDe(a?.alta_em);
    return s && s >= de && s <= ate;
  });
  const obitos = saidas.filter(a => a?.desfecho === "obito").length;

  const porTipo = t => (infeccoes || []).filter(i => i?.tipo === t).length;

  const out = {
    periodo: { de, ate },
    pacienteDias: pac.total,
    diasCegos: disp.cegos,
    cobertura: disp.total > 0 ? disp.registrados / disp.total : null,
    saidas: saidas.length,
    lista: [],
  };

  // ── 1. Mortalidade absoluta ────────────────────────────────
  out.lista.push(indicador({
    nome: "Taxa de mortalidade absoluta", norma: "IN 4/2010",
    numerador: obitos, denominador: saidas.length, fator: 100, unidade: "%",
    cegos: 0, totalDias: disp.total,
    nota: "Óbitos sobre saídas da UTI no período. Não depende de checklist.",
  }));

  // ── 2. Mortalidade ESTIMADA ────────────────────────────────
  // 🔴 NÃO CALCULADA, DE PROPÓSITO. Ela exige um modelo de probabilidade
  // (SAPS 3 ou APACHE), e as fontes públicas da equação regional do SAPS 3
  // para a América do Sul DIVERGEM NO SINAL do intercepto. Publicar aqui um
  // número que pode estar invertido seria pior que não publicar: ele entra
  // na razão de mortalidade padronizada, que é como o serviço se compara.
  // Ver `gravidade.js` — o SCORE do SAPS 3 é calculado; a probabilidade,
  // não, até alguém conferir a equação no artigo original (Moreno, 2005).
  out.lista.push({
    nome: "Taxa de mortalidade estimada", norma: "IN 4/2010",
    numerador: null, denominador: null, valor: null, unidade: "%",
    diasCegos: 0, cobertura: null, confiavel: false,
    nota: "Não calculada: depende da equação de probabilidade do SAPS 3, que precisa ser conferida no artigo original antes de virar número aqui.",
  });

  // ── 3. Tempo médio de permanência ──────────────────────────
  const permanencias = saidas
    .map(a => {
      const e = diaDe(a?.admissao_em), s = diaDe(a?.alta_em);
      if (!e || !s) return null;
      let n = 0;
      for (let d = e; d && d < s; d = somarDias(d, 1)) n++;
      return e === s ? 1 : n;
    })
    .filter(n => n != null);
  out.lista.push(indicador({
    nome: "Tempo médio de permanência", norma: "IN 4/2010",
    numerador: permanencias.reduce((a, b) => a + b, 0),
    denominador: permanencias.length, fator: 1, unidade: "dias",
    cegos: 0, totalDias: disp.total,
  }));

  // ── 4. Reinternação em 24 h ────────────────────────────────
  out.lista.push(indicador({
    nome: "Taxa de reinternação em 24 h", norma: "IN 4/2010",
    numerador: reinternacoes24h(admissoes, de, ate).length,
    denominador: saidas.length, fator: 100, unidade: "%",
    cegos: 0, totalDias: disp.total,
    nota: "Alta da UTI e nova admissão do mesmo prontuário em menos de 24 h.",
  }));

  // ── 5 a 10. Os que dependem de dispositivo-dia ─────────────
  for (const k of ORDEM_DISPOSITIVOS) {
    const d = DISPOSITIVOS[k];
    out.lista.push(indicador({
      nome: `Taxa de utilização de ${d.nome.toLowerCase()}`, norma: "IN 4/2010",
      numerador: disp[k], denominador: pac.total, fator: 100, unidade: "%",
      cegos: disp.cegos, totalDias: disp.total,
    }));
    out.lista.push(indicador({
      nome: `Densidade de incidência de ${d.infeccao}`, norma: "IN 4/2010",
      numerador: porTipo(d.infeccao), denominador: disp[k], fator: 1000,
      unidade: `por 1.000 ${d.chave}-dias`,
      cegos: disp.cegos, totalDias: disp.total,
      nota: `${d.rotuloInfeccao}. O caso vem do SCIH; aqui entra só o denominador.`,
    }));
  }

  out.dispositivoDias = disp;
  return out;
}

/**
 * As reinternações em menos de 24 h.
 *
 * ⚠️ É MEDIDA DE QUALIDADE DA ALTA, não de gravidade: voltar para a UTI no
 * mesmo dia costuma significar que o paciente saiu cedo demais. Devolve a
 * LISTA, não a contagem, porque uma por uma é como a reunião discute —
 * contagem de reinternação não deixa ninguém agir.
 */
export function reinternacoes24h(admissoes, de, ate) {
  const porPront = {};
  for (const a of admissoes || []) {
    if (!a?.prontuario || !a?.admissao_em) continue;
    (porPront[a.prontuario] ||= []).push(a);
  }
  const achadas = [];
  for (const [prontuario, lista] of Object.entries(porPront)) {
    const ord = [...lista].sort((x, y) => String(x.admissao_em).localeCompare(String(y.admissao_em)));
    for (let i = 1; i < ord.length; i++) {
      const anterior = ord[i - 1], atual = ord[i];
      if (!anterior.alta_em) continue;
      const saiu = new Date(anterior.alta_em).getTime();
      const voltou = new Date(atual.admissao_em).getTime();
      if (Number.isNaN(saiu) || Number.isNaN(voltou)) continue;
      const horas = (voltou - saiu) / 3600000;
      const diaVolta = diaDe(atual.admissao_em);
      if (horas >= 0 && horas < 24 && diaVolta >= de && diaVolta <= ate) {
        achadas.push({
          prontuario, iniciais: atual.iniciais ?? anterior.iniciais ?? null,
          saiuEm: anterior.alta_em, voltouEm: atual.admissao_em,
          horas: Math.round(horas * 10) / 10,
          leito: atual.leito ?? null,
        });
      }
    }
  }
  return achadas;
}

/**
 * Onde estão os buracos — para alguém poder fechá-los.
 *
 * Um indicador que diz "23 dias cegos" sem dizer QUAIS não ajuda ninguém:
 * o número vira resmungo na reunião. Esta função devolve o par
 * (paciente, dia) que falta, que é uma tarefa que alguém consegue fazer.
 */
export function diasSemRegistro(admissoes, dias, de, ate) {
  const tem = new Set();
  for (const d of dias || []) {
    const dia = diaDe(d?.dia ?? d?.data);
    if (dia && d?.prontuario) tem.add(`${d.prontuario}|${dia}`);
  }
  const faltam = [];
  for (const a of admissoes || []) {
    const pront = a?.prontuario;
    const entrada = diaDe(a?.admissao_em);
    if (!pront || !entrada) continue;
    const saida = diaDe(a?.alta_em);
    const ini = entrada > de ? entrada : de;
    let fim = saida ? somarDias(saida, -1) : ate;
    if (saida && saida === entrada) fim = entrada;
    if (fim > ate) fim = ate;
    for (let d = ini; d && d <= fim; d = somarDias(d, 1)) {
      if (!tem.has(`${pront}|${d}`)) {
        faltam.push({ prontuario: pront, iniciais: a.iniciais ?? null, leito: a.leito ?? null, dia: d });
      }
    }
  }
  return faltam.sort((x, y) => x.dia.localeCompare(y.dia) || String(x.leito).localeCompare(String(y.leito)));
}
