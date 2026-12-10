// ═══════════════════════════════════════════════════════════
// UTI — a camada de leitura e escrita
//
// Toda carga devolve `{ lista, lido }` ou `{ ..., incompleto }`, nunca uma
// lista vazia crua: na UTI, "nenhum paciente em ventilação mecânica" e "não
// consegui ler quem está em ventilação mecânica" são frases com desfechos
// opostos, e as duas davam lista vazia antes do `listaLida`
// (ver src/util/leitura.js).
//
// 🔴 AQUI A MENTIRA É MAIS CARA QUE NO RESTO DO SISTEMA. Uma leitura que
// falha e vira zero não deixa só um painel bonito: ela encolhe o
// dispositivo-dia, e o dispositivo-dia é o denominador do indicador que vai
// para a vigilância sanitária.
// ═══════════════════════════════════════════════════════════

import { listaLida, algumaFalhou, naoDeuParaLer } from "../util/leitura.js";
import { todayStr } from "../util/datas.js";
import { somarDias, diaDe } from "./indicadores.js";

/** O setor da UTI em `leitos.setor`. Texto, configurável por hospital. */
export const SETOR_UTI = "UTI";

const C_ADM = "id,prontuario,iniciais,episodio_id,leito,admissao_em,alta_em," +
  "procedencia,motivo,desfecho,destino,peso_kg,altura_cm,sexo,saps3,saps3_em,readmissao_de,observacao";
const C_DIA = "id,admissao_id,prontuario,dia,vm,cvc,svd,vm_desde,cvc_desde,svd_desde," +
  "bundles,meta_rass,observacao,registrado_por,atualizado_em";

/**
 * O MAPA DA UTI — os 10 leitos com quem está neles.
 *
 * Lê quatro fontes e as cruza: os leitos do setor, as admissões abertas, o
 * registro de hoje e as escalas mais recentes. `incompleto` fica verdadeiro
 * se QUALQUER uma falhar, porque um mapa com um leito a menos é pior que
 * nenhum mapa — ele parece completo.
 */
export async function carregarMapa(sb, { setor = SETOR_UTI, hoje = todayStr() } = {}) {
  if (!sb) return { leitos: [], incompleto: true, porQue: "Sem conexão." };

  const [leitosR, admR, diaR, escalasR, infR, ventR] = await Promise.all([
    sb(`leitos?setor=eq.${encodeURIComponent(setor)}&select=identificacao,status,iniciais,prontuario,motivo,data_internacao,setor&order=identificacao.asc`).catch(() => null),
    sb(`uti_admissoes?alta_em=is.null&select=${C_ADM}&order=admissao_em.asc&limit=100`).catch(() => null),
    sb(`uti_dia?dia=eq.${hoje}&select=${C_DIA}&limit=100`).catch(() => null),
    sb("enf_escalas?select=prontuario,tipo,score,classificacao,nivel,aferido_em&order=aferido_em.desc&limit=600").catch(() => null),
    sb("uti_infusoes?fim_em=is.null&select=id,admissao_id,prontuario,droga,vazao_ml_h,dose,dose_unidade,peso_kg&limit=300").catch(() => null),
    sb("uti_ventilacao?select=id,admissao_id,prontuario,modo,fio2,peep,volume_corrente,fr,ppico,pplato,pao2,paco2,ph,cuff_cmh2o,aferido_em&order=aferido_em.desc&limit=200").catch(() => null),
  ]);

  const leitosUti = listaLida(leitosR);
  const admissoes = listaLida(admR);
  const dias = listaLida(diaR);
  const escalas = listaLida(escalasR);
  const infusoes = listaLida(infR);
  const ventilacoes = listaLida(ventR);

  const porPront = {};
  for (const a of admissoes) if (a?.prontuario) porPront[a.prontuario] = a;

  const diaPorAdm = {};
  for (const d of dias) if (d?.admissao_id != null) diaPorAdm[d.admissao_id] = d;

  // A MAIS RECENTE de cada escala, por paciente. A lista vem ordenada por
  // data decrescente, então a primeira que aparece é a boa.
  const ultimaEscala = {};
  for (const e of escalas) {
    const k = `${e?.prontuario}|${e?.tipo}`;
    if (e?.prontuario && e?.tipo && !ultimaEscala[k]) ultimaEscala[k] = e;
  }

  const ultimaVent = {};
  for (const v of ventilacoes) if (v?.admissao_id != null && !ultimaVent[v.admissao_id]) ultimaVent[v.admissao_id] = v;

  const infPorAdm = {};
  for (const i of infusoes) if (i?.admissao_id != null) (infPorAdm[i.admissao_id] ||= []).push(i);

  const leitos = leitosUti.map(l => {
    const adm = l?.prontuario ? porPront[l.prontuario] || null : null;
    const dia = adm ? diaPorAdm[adm.id] || null : null;
    return {
      leito: l.identificacao,
      status: l.status,
      iniciais: l.iniciais || adm?.iniciais || null,
      prontuario: l.prontuario || null,
      // 🔴 O CASO QUE A TELA PRECISA GRITAR: leito ocupado SEM admissão na
      // UTI. O paciente está no leito e o módulo não sabe dele, então ele
      // não tem dispositivo-dia, não tem bundle, não entra em indicador
      // nenhum. É um paciente invisível para a vigilância.
      semAdmissao: l.status === "ocupado" && !!l.prontuario && !adm,
      admissao: adm,
      dia,
      diasDeUti: adm ? diasEntre(diaDe(adm.admissao_em), todayStr()) + 1 : null,
      escalas: {
        rass: ultimaEscala[`${l.prontuario}|rass`] || null,
        glasgow: ultimaEscala[`${l.prontuario}|glasgow`] || null,
        braden: ultimaEscala[`${l.prontuario}|braden`] || null,
        bps: ultimaEscala[`${l.prontuario}|bps`] || null,
        cpot: ultimaEscala[`${l.prontuario}|cpot`] || null,
        dor: ultimaEscala[`${l.prontuario}|dor`] || null,
      },
      ventilacao: adm ? ultimaVent[adm.id] || null : null,
      infusoes: adm ? infPorAdm[adm.id] || [] : [],
    };
  });

  // Admissão aberta cujo paciente não está em leito nenhum da UTI: o
  // contrário do caso acima, e igualmente um furo (alta dada no Giro de
  // Leitos sem fechar a admissão da UTI).
  const nosLeitos = new Set(leitosUti.map(l => l.prontuario).filter(Boolean));
  const admSemLeito = admissoes.filter(a => a?.prontuario && !nosLeitos.has(a.prontuario));

  return {
    leitos, admissoes, admSemLeito,
    incompleto: algumaFalhou(leitosUti, admissoes, dias, escalas, infusoes, ventilacoes),
    naoLeu: {
      leitos: naoDeuParaLer(leitosUti), admissoes: naoDeuParaLer(admissoes),
      dias: naoDeuParaLer(dias), escalas: naoDeuParaLer(escalas),
      infusoes: naoDeuParaLer(infusoes), ventilacoes: naoDeuParaLer(ventilacoes),
    },
    hoje,
  };
}

function diasEntre(de, ate) {
  if (!de || !ate) return 0;
  let n = 0;
  for (let d = de; d && d < ate; d = somarDias(d, 1)) n++;
  return n;
}

/** As admissões (abertas e fechadas) de um período — base dos indicadores. */
export async function carregarPeriodo(sb, de, ate) {
  if (!sb) return { admissoes: [], dias: [], infeccoes: [], incompleto: true };
  const [admR, diaR, infR] = await Promise.all([
    // Pega quem ENTROU até o fim da janela e não saiu antes do início dela.
    sb(`uti_admissoes?admissao_em=lte.${ate}T23:59:59&or=(alta_em.is.null,alta_em.gte.${de}T00:00:00)&select=${C_ADM}&order=admissao_em.asc&limit=1000`).catch(() => null),
    sb(`uti_dia?dia=gte.${de}&dia=lte.${ate}&select=${C_DIA}&limit=4000`).catch(() => null),
    // A infecção vem do SCIH: é ele quem decide o que é caso.
    sb(`scih_casos?data_resultado=gte.${de}&data_resultado=lte.${ate}&select=id,prontuario,leito,germe,tipo,data_resultado,status&limit=500`).catch(() => null),
  ]);
  const admissoes = listaLida(admR), dias = listaLida(diaR), infeccoes = listaLida(infR);
  return {
    admissoes, dias, infeccoes,
    incompleto: algumaFalhou(admissoes, dias, infeccoes),
    // 🔴 A falha do SCIH é especial: sem ela, a densidade de incidência sai
    // com NUMERADOR ZERO e denominador cheio — "zero infecção". A tela
    // precisa dizer que não leu, nunca mostrar o zero.
    scihNaoLeu: naoDeuParaLer(infeccoes),
  };
}

/** O balanço hídrico de uma admissão, nos últimos `dias` dias. */
export async function carregarBalanco(sb, admissaoId, { dias = 7, hoje = todayStr() } = {}) {
  if (!sb || admissaoId == null) return { lancamentos: [], diasJanela: [], incompleto: true };
  const desde = somarDias(hoje, -(dias - 1));
  const r = await sb(`uti_balanco?admissao_id=eq.${admissaoId}&momento=gte.${desde}T00:00:00` +
    "&select=id,sentido,via,sitio,volume_ml,estimado,momento,corrige_id,motivo_correcao,profissional_nome" +
    "&order=momento.desc&limit=2000").catch(() => null);
  const todos = listaLida(r);
  // 🔴 LANÇAMENTO CORRIGIDO SAI DA SOMA. A tabela é append-only: a correção
  // é uma linha nova apontando para a antiga. Somar as duas contaria o
  // volume duas vezes, e um balanço corrigido ficaria pior que o errado.
  const corrigidos = new Set(todos.map(l => l?.corrige_id).filter(x => x != null));
  const lancamentos = todos.filter(l => !corrigidos.has(l.id));
  const diasJanela = [];
  for (let i = dias - 1; i >= 0; i--) diasJanela.push(somarDias(hoje, -i));
  return {
    lancamentos, diasJanela,
    substituidos: todos.length - lancamentos.length,
    incompleto: naoDeuParaLer(todos),
  };
}

/** O SOFA de uma admissão, do mais recente para o mais antigo. */
export async function carregarSofa(sb, admissaoId, { limite = 30 } = {}) {
  if (!sb || admissaoId == null) return { registros: [], incompleto: true };
  const r = await sb(`uti_sofa?admissao_id=eq.${admissaoId}&select=*&order=aferido_em.desc&limit=${limite}`).catch(() => null);
  const registros = listaLida(r);
  // Um por dia: o mais recente de cada, porque exame chega ao longo do dia.
  const porDia = {};
  for (const s of registros) if (s?.dia && !porDia[s.dia]) porDia[s.dia] = s;
  return {
    registros,
    porDia,
    dias: Object.keys(porDia).sort(),
    incompleto: naoDeuParaLer(registros),
  };
}

/** A ventilação de uma admissão, série temporal. */
export async function carregarVentilacao(sb, admissaoId, { limite = 60 } = {}) {
  if (!sb || admissaoId == null) return { registros: [], incompleto: true };
  const r = await sb(`uti_ventilacao?admissao_id=eq.${admissaoId}&select=*&order=aferido_em.desc&limit=${limite}`).catch(() => null);
  const registros = listaLida(r);
  return { registros, ultimo: registros[0] || null, incompleto: naoDeuParaLer(registros) };
}

/** As infusões de uma admissão (abertas primeiro). */
export async function carregarInfusoes(sb, admissaoId, { limite = 80 } = {}) {
  if (!sb || admissaoId == null) return { abertas: [], encerradas: [], incompleto: true };
  const r = await sb(`uti_infusoes?admissao_id=eq.${admissaoId}&select=*&order=inicio_em.desc&limit=${limite}`).catch(() => null);
  const todas = listaLida(r);
  return {
    abertas: todas.filter(i => !i.fim_em),
    encerradas: todas.filter(i => i.fim_em),
    incompleto: naoDeuParaLer(todas),
  };
}

/** As passagens de plantão de um dia. */
export async function carregarPassagens(sb, { dia = todayStr(), dias = 3 } = {}) {
  if (!sb) return { lista: [], incompleto: true };
  const desde = somarDias(dia, -(dias - 1));
  const r = await sb(`uti_passagem?dia=gte.${desde}&dia=lte.${dia}&select=*&order=passado_em.desc&limit=30`).catch(() => null);
  const lista = listaLida(r);
  return { lista, incompleto: naoDeuParaLer(lista) };
}

// ═══════════════════════════════════════════════════════════
// ESCRITA
//
// Toda gravação devolve `{ ok, motivo }` — nunca lança. A beira do leito
// não pode perder um lançamento por causa de um `throw` não tratado, e
// `{ ok: false, motivo }` é o que a tela sabe mostrar.
// ═══════════════════════════════════════════════════════════

const autoria = u => ({
  profissional_nome: u?.nome || u?.name || null,
  conselho: u?.conselho || null,
  registro_conselho: u?.registro_conselho || null,
  usuario: u?.email || u?.usuario || null,
});

async function inserir(sb, tabela, corpo, oQue) {
  const r = await sb(tabela, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(corpo),
  }).catch(() => null);
  if (!Array.isArray(r) || !r.length) return { ok: false, motivo: `Não gravei ${oQue}. O banco recusou — confira os campos obrigatórios e a permissão de escrita na UTI.` };
  return { ok: true, registro: r[0] };
}

/** Admite um paciente na UTI. */
export async function admitir(sb, dados, currentUser) {
  if (!sb) return { ok: false, motivo: "Sem conexão." };
  if (!dados?.prontuario) return { ok: false, motivo: "Sem prontuário não há admissão: o dispositivo-dia e o indicador penduram no prontuário." };
  return inserir(sb, "uti_admissoes", {
    prontuario: dados.prontuario,
    iniciais: dados.iniciais || null,
    episodio_id: dados.episodio_id ?? null,
    leito: dados.leito || null,
    admissao_em: dados.admissao_em || new Date().toISOString(),
    procedencia: dados.procedencia || null,
    motivo: dados.motivo || null,
    peso_kg: numOuNulo(dados.peso_kg),
    altura_cm: numOuNulo(dados.altura_cm),
    sexo: dados.sexo || null,
    saps3: numOuNulo(dados.saps3),
    saps3_em: dados.saps3 ? new Date().toISOString() : null,
    readmissao_de: dados.readmissao_de ?? null,
    observacao: dados.observacao || null,
    ...autoria(currentUser),
  }, "a admissão");
}

/** Dá alta da UTI. */
export async function darAltaDaUti(sb, admissaoId, { desfecho, destino, observacao } = {}, currentUser) {
  if (!sb || admissaoId == null) return { ok: false, motivo: "Sem conexão." };
  if (!desfecho) return { ok: false, motivo: "O desfecho é obrigatório: a taxa de mortalidade sai dele." };
  const r = await sb(`uti_admissoes?id=eq.${admissaoId}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      alta_em: new Date().toISOString(),
      desfecho, destino: destino || null,
      observacao: observacao || null,
      ...autoria(currentUser),
    }),
  }).catch(() => null);
  if (!Array.isArray(r) || !r.length) return { ok: false, motivo: "Não registrei a alta." };
  return { ok: true, registro: r[0] };
}

/**
 * Grava (ou atualiza) o registro diário.
 *
 * 🔴 AS TRÊS RESPOSTAS DE DISPOSITIVO SÃO OBRIGATÓRIAS, e a trava está
 * aqui também, não só no banco. "Não marquei" não pode virar "não tem": é
 * o que infla a densidade de incidência sem infecção nenhuma.
 */
export async function salvarDia(sb, dados, currentUser) {
  if (!sb) return { ok: false, motivo: "Sem conexão." };
  if (dados?.admissao_id == null) return { ok: false, motivo: "Sem admissão não há registro diário." };
  for (const k of ["vm", "cvc", "svd"]) {
    if (dados[k] !== true && dados[k] !== false) {
      return { ok: false, motivo: `Responda os três dispositivos (ventilação, cateter central, sonda vesical). Falta: ${k.toUpperCase()}. Em branco não é "não tem" — em branco faz o indicador de infecção subir sem infecção nenhuma.` };
    }
  }
  const corpo = {
    admissao_id: dados.admissao_id,
    prontuario: dados.prontuario,
    dia: dados.dia || todayStr(),
    vm: dados.vm, cvc: dados.cvc, svd: dados.svd,
    vm_desde: dados.vm_desde || null,
    cvc_desde: dados.cvc_desde || null,
    svd_desde: dados.svd_desde || null,
    bundles: dados.bundles || {},
    meta_rass: dados.meta_rass || null,
    observacao: dados.observacao || null,
    registrado_por: currentUser?.nome || currentUser?.name || null,
    conselho: currentUser?.conselho || null,
    registro_conselho: currentUser?.registro_conselho || null,
    usuario: currentUser?.email || currentUser?.usuario || null,
  };
  // `on conflict` do PostgREST: uma linha por (admissao, dia).
  const r = await sb("uti_dia?on_conflict=admissao_id,dia", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(corpo),
  }).catch(() => null);
  if (!Array.isArray(r) || !r.length) return { ok: false, motivo: "Não gravei o registro do dia." };
  return { ok: true, registro: r[0] };
}

/** Lança no balanço hídrico. Append-only. */
export async function lancarBalanco(sb, dados, currentUser) {
  if (!sb) return { ok: false, motivo: "Sem conexão." };
  if (dados?.admissao_id == null || !dados?.via) return { ok: false, motivo: "Falta a admissão ou a via." };
  const v = numOuNulo(dados.volume_ml);
  if (v == null || v < 0) return { ok: false, motivo: "Volume em branco não é zero mililitro. Informe o volume." };
  return inserir(sb, "uti_balanco", {
    admissao_id: dados.admissao_id,
    prontuario: dados.prontuario,
    sentido: dados.sentido,
    via: dados.via,
    sitio: dados.sitio || null,
    volume_ml: v,
    estimado: dados.estimado === true,
    momento: dados.momento || new Date().toISOString(),
    corrige_id: dados.corrige_id ?? null,
    motivo_correcao: dados.motivo_correcao || null,
    ...autoria(currentUser),
  }, "o lançamento do balanço");
}

/** Grava o SOFA do dia, com o resultado já calculado. */
export async function lancarSofa(sb, { admissao_id, prontuario, dia, medidas, resultado }, currentUser) {
  if (!sb) return { ok: false, motivo: "Sem conexão." };
  if (admissao_id == null) return { ok: false, motivo: "Falta a admissão." };
  return inserir(sb, "uti_sofa", {
    admissao_id, prontuario, dia: dia || todayStr(),
    ...medidas,
    total: resultado?.total ?? null,
    por_sistema: resultado?.porSistema ?? null,
    faltando: resultado?.faltando ?? null,
    completo: resultado?.completo ?? null,
    ...autoria(currentUser),
  }, "o SOFA");
}

/** Grava um registro de ventilação. Append-only. */
export async function lancarVentilacao(sb, dados, currentUser) {
  if (!sb) return { ok: false, motivo: "Sem conexão." };
  if (dados?.admissao_id == null) return { ok: false, motivo: "Falta a admissão." };
  const campos = ["modo", "fio2", "peep", "volume_corrente", "fr", "pressao_suporte", "ppico",
                  "pplato", "pao2", "paco2", "ph", "bicarbonato", "lactato", "cuff_cmh2o"];
  const corpo = { admissao_id: dados.admissao_id, prontuario: dados.prontuario, ...autoria(currentUser) };
  for (const c of campos) corpo[c] = c === "modo" ? (dados.modo || null) : numOuNulo(dados[c]);
  return inserir(sb, "uti_ventilacao", corpo, "o registro de ventilação");
}

/** Abre uma infusão contínua, com a dose e A UNIDADE DELA congeladas. */
export async function abrirInfusao(sb, dados, currentUser) {
  if (!sb) return { ok: false, motivo: "Sem conexão." };
  if (dados?.admissao_id == null || !dados?.droga) return { ok: false, motivo: "Falta a admissão ou a droga." };
  if (dados.dose != null && !dados.dose_unidade) {
    return { ok: false, motivo: "Dose sem unidade não é dose. Cada droga tem a sua, e minuto e hora diferem por 60." };
  }
  return inserir(sb, "uti_infusoes", {
    admissao_id: dados.admissao_id,
    prontuario: dados.prontuario,
    droga: dados.droga,
    diluicao_mg: numOuNulo(dados.diluicao_mg),
    diluicao_unidades: numOuNulo(dados.diluicao_unidades),
    diluicao_volume_ml: numOuNulo(dados.diluicao_volume_ml),
    vazao_ml_h: numOuNulo(dados.vazao_ml_h),
    dose: numOuNulo(dados.dose),
    dose_unidade: dados.dose_unidade || null,
    peso_kg: numOuNulo(dados.peso_kg),
    inicio_em: dados.inicio_em || new Date().toISOString(),
    ...autoria(currentUser),
  }, "a infusão");
}

/** Encerra uma infusão. */
export async function encerrarInfusao(sb, id, motivo, currentUser) {
  if (!sb || id == null) return { ok: false, motivo: "Sem conexão." };
  const r = await sb(`uti_infusoes?id=eq.${id}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ fim_em: new Date().toISOString(), motivo_fim: motivo || null, ...autoria(currentUser) }),
  }).catch(() => null);
  if (!Array.isArray(r) || !r.length) return { ok: false, motivo: "Não encerrei a infusão." };
  return { ok: true, registro: r[0] };
}

/** Registra a passagem de plantão. */
export async function registrarPassagem(sb, dados, currentUser) {
  if (!sb) return { ok: false, motivo: "Sem conexão." };
  if (!dados?.turno) return { ok: false, motivo: "Falta o turno." };
  return inserir(sb, "uti_passagem", {
    dia: dados.dia || todayStr(),
    turno: dados.turno,
    de_quem: dados.de_quem || currentUser?.nome || null,
    para_quem: dados.para_quem || null,
    pendencias: dados.pendencias || [],
    observacao: dados.observacao || null,
    ...autoria(currentUser),
  }, "a passagem de plantão");
}

/** Aplica uma escala na tabela que já existe — `enf_escalas`, não uma nova. */
export async function aplicarEscala(sb, { prontuario, episodio_id, tipo, itens, score, classificacao, nivel, sitio }, currentUser) {
  if (!sb) return { ok: false, motivo: "Sem conexão." };
  if (!prontuario || !tipo) return { ok: false, motivo: "Falta o paciente ou a escala." };
  return inserir(sb, "enf_escalas", {
    prontuario, episodio_id: episodio_id ?? null,
    tipo, itens: itens || {},
    score: score ?? null, classificacao: classificacao || null, nivel: nivel || null,
    sitio: sitio || null,
    aplicado_por: currentUser?.nome || currentUser?.name || null,
    categoria: currentUser?.categoria || null,
    conselho: currentUser?.conselho || null,
    registro_conselho: currentUser?.registro_conselho || null,
    aferido_em: new Date().toISOString(),
  }, "a escala");
}

function numOuNulo(v) {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
