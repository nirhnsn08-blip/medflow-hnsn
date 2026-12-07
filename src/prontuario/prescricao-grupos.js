// ═══════════════════════════════════════════════════════════
// PRESCRIÇÃO EM GRUPOS — soluções, gasoterapia e o resto
//
// Onda 2 da auditoria Valentrax × Tasy. O Tasy monta a prescrição em
// grupos (Nutrição; Soluções e medicamentos; Gasoterapia; Cuidados e
// procedimentos) e calcula a vazão da solução a partir de volume e tempo.
// Aqui: o vocabulário, as contas e as conferências. Puro e testado — a
// tela (`NovaPrescricao.jsx`) só desenha.
//
// O banco é supabase/migracao-pep-prescricao-grupos.sql.
// ═══════════════════════════════════════════════════════════

/** Os grupos, na ordem em que a prescrição é lida. */
export const GRUPOS = [
  { chave: "nutricao", titulo: "Nutrição", tipos: ["dieta"] },
  { chave: "solucoes", titulo: "Soluções e medicamentos", tipos: ["medicamento", "solucao", "soro"] },
  { chave: "gasoterapia", titulo: "Gasoterapia", tipos: ["gasoterapia", "oxigenoterapia"] },
  { chave: "cuidados", titulo: "Cuidados e procedimentos",
    tipos: ["cuidado", "cuidado_enfermagem", "procedimento", "curativo", "fisioterapia", "exame"] },
];

/**
 * Os itens de uma prescrição, em grupos — sem grupo vazio, sem perder item.
 *
 * ⚠️ TIPO DESCONHECIDO NÃO SOME. Uma prescrição antiga, ou gravada por
 * outro caminho, pode ter um tipo que esta lista não conhece; o item vai
 * para "Outros" em vez de desaparecer da tela. Item que some da prescrição
 * é item que ninguém administra.
 *
 * Cada item sai com `indice`, a posição dele na lista original — é o que a
 * tela usa para remover o item certo.
 */
export function agruparItens(itens) {
  const lista = (Array.isArray(itens) ? itens : []).map((item, indice) => ({ item, indice }));
  const conhecidos = new Set(GRUPOS.flatMap(g => g.tipos));
  const grupos = GRUPOS.map(g => ({ chave: g.chave, titulo: g.titulo,
    itens: lista.filter(x => g.tipos.includes(x.item?.tipo || "medicamento")) }));
  const outros = lista.filter(x => !conhecidos.has(x.item?.tipo || "medicamento"));
  if (outros.length) grupos.push({ chave: "outros", titulo: "Outros", itens: outros });
  return grupos.filter(g => g.itens.length);
}

// ── SOLUÇÕES ────────────────────────────────────────────────

export const DILUENTES = ["SF 0,9%", "SG 5%", "SGF (glicofisiológico)", "Ringer lactato", "Água destilada"];

/**
 * Macrogotas: 20 gotas = 1 mL. Gotas/min = volume / (horas × 3), que é a
 * conta da enfermagem brasileira; microgotas/min = mL/h.
 */
const GOTAS_POR_ML = 20;
/** A partir daqui a tela pede conferência; o banco só recusa acima de 3000. */
export const VAZAO_ALTA_ML_H = 500;

const num = v => (v === "" || v == null ? null : Number(v));
const arred = (v, casas = 1) => Math.round(v * 10 ** casas) / 10 ** casas;

/**
 * A vazão de uma solução.
 *
 * Dois jeitos de prescrever, os dois do dia a dia:
 *   · volume + tempo ("SF 0,9% 1000 mL em 12 h") → a vazão é calculada;
 *   · vazão direta ("SF 0,9% a 80 mL/h", soro contínuo) → o tempo, se
 *     houver volume, é calculado.
 *
 * Devolve `{ vazao_ml_h, tempo_infusao_min, gotas_min, microgotas_min,
 * erro, avisos }`. `erro` impede adicionar o item; `avisos` não.
 */
export function calcularInfusao({ volume_ml, tempo_infusao_min, vazao_ml_h } = {}) {
  const vol = num(volume_ml), tempo = num(tempo_infusao_min), vaz = num(vazao_ml_h);
  const avisos = [];
  const r = { vazao_ml_h: null, tempo_infusao_min: null, gotas_min: null, microgotas_min: null, erro: null, avisos };

  for (const [nome, v] of [["Volume", vol], ["Tempo", tempo], ["Vazão", vaz]]) {
    if (v != null && !(Number.isFinite(v) && v > 0)) return { ...r, erro: `${nome} precisa ser um número maior que zero.` };
  }
  if (vol != null && vol > 5000) return { ...r, erro: "Volume acima de 5000 mL numa só solução — confira a digitação." };

  let vazao = vaz;
  let minutos = tempo;
  if (vol != null && tempo != null) {
    vazao = vol / (tempo / 60);
    // As duas formas preenchidas e discordando: não se escolhe uma em
    // silêncio — qual delas o médico quis dizer?
    if (vaz != null && Math.abs(vaz - vazao) / vazao > 0.05) {
      return { ...r, erro: `Volume e tempo dão ${arred(vazao)} mL/h, mas a vazão escrita é ${vaz} mL/h. Deixe só um dos dois jeitos.` };
    }
  } else if (vol != null && vaz != null) {
    minutos = (vol / vaz) * 60;
  } else if (vaz == null) {
    return { ...r, erro: "Informe volume e tempo, ou a vazão em mL/h." };
  }

  if (vazao > 3000) return { ...r, erro: `${arred(vazao)} mL/h é acima do que o banco aceita (3000 mL/h) — confira volume e tempo.` };
  if (vazao >= VAZAO_ALTA_ML_H) avisos.push(`Vazão de ${arred(vazao)} mL/h é alta: confirme que é reposição rápida e não erro de tempo.`);
  if (minutos != null && minutos > 1440) return { ...r, erro: "Tempo de infusão acima de 24 h — divida em mais de uma solução." };

  return {
    ...r,
    vazao_ml_h: arred(vazao),
    tempo_infusao_min: minutos != null ? Math.round(minutos) : null,
    gotas_min: Math.round(vazao * GOTAS_POR_ML / 60),
    microgotas_min: Math.round(vazao),
  };
}

/** O texto da vazão como a enfermagem lê — vai para `velocidade_infusao`. */
export function textoDaVazao({ vazao_ml_h, gotas_min } = {}) {
  if (!Number.isFinite(Number(vazao_ml_h)) || vazao_ml_h == null) return null;
  const v = String(arred(Number(vazao_ml_h))).replace(".", ",");
  return `${v} mL/h${gotas_min != null ? ` · ${gotas_min} gotas/min` : ""}`;
}

/** "720" → "12 h"; "90" → "1 h 30 min"; "30" → "30 min". */
export function textoDoTempo(min) {
  const m = Number(min);
  if (!Number.isFinite(m) || m <= 0) return null;
  const h = Math.floor(m / 60), r = Math.round(m % 60);
  return h ? `${h} h${r ? ` ${r} min` : ""}` : `${r} min`;
}

// ── GASOTERAPIA ─────────────────────────────────────────────

/**
 * O MESMO vocabulário dos sinais vitais (`o2_dispositivo` em
 * `pep_sinais_vitais`): o que se prescreve e o que se afere têm de
 * conversar — "prescrito cateter 2 L/min, aferido em máscara 10 L/min" é a
 * comparação que mostra piora.
 */
export const DISPOSITIVOS_O2 = [
  ["cateter", "Cateter nasal"], ["mascara", "Máscara"],
  ["venturi", "Máscara de Venturi"], ["reservatorio", "Máscara com reservatório"],
  ["vni", "VNI"], ["tot", "Tubo orotraqueal"], ["traqueo", "Traqueostomia"],
];
const NOME_DISPOSITIVO = Object.fromEntries(DISPOSITIVOS_O2);
/** As válvulas da máscara de Venturi. */
export const FIO2_VENTURI = [24, 28, 31, 35, 40, 50];
/** Dispositivos em que o que se prescreve é FiO₂, e não fluxo. */
const POR_FIO2 = new Set(["venturi", "vni", "tot", "traqueo"]);
export const precisaDeFio2 = d => POR_FIO2.has(d);

/**
 * Confere uma gasoterapia antes de entrar no rascunho.
 *
 * ⚠️ AS FAIXAS SÃO AVISO, NÃO RECUSA. São as faixas de uso de cada
 * dispositivo (cateter nasal até 6 L/min; máscara simples a partir de 5;
 * reservatório 10–15), e há exceção clínica para todas. O banco recusa só o
 * impossível (fluxo acima de 80 L/min, FiO₂ fora de 21–100%).
 */
export function conferirGasoterapia({ o2_dispositivo, o2_fluxo_l_min, o2_fio2, spo2_alvo } = {}) {
  const d = o2_dispositivo, fluxo = num(o2_fluxo_l_min), fio2 = num(o2_fio2), alvo = num(spo2_alvo);
  const avisos = [];
  if (!NOME_DISPOSITIVO[d]) return { erro: "Escolha o dispositivo.", avisos };
  if (fluxo != null && !(Number.isFinite(fluxo) && fluxo > 0 && fluxo <= 80)) return { erro: "Fluxo precisa estar entre 0 e 80 L/min.", avisos };
  if (fio2 != null && !(Number.isFinite(fio2) && fio2 >= 21 && fio2 <= 100)) return { erro: "FiO₂ precisa estar entre 21% e 100%.", avisos };
  if (alvo != null && !(Number.isFinite(alvo) && alvo >= 80 && alvo <= 100)) return { erro: "SpO₂ alvo precisa estar entre 80% e 100%.", avisos };

  if (precisaDeFio2(d)) {
    if (fio2 == null) return { erro: `${NOME_DISPOSITIVO[d]}: informe a FiO₂.`, avisos };
    if (d === "venturi" && !FIO2_VENTURI.includes(fio2)) avisos.push(`A máscara de Venturi tem válvulas de ${FIO2_VENTURI.join(", ")}% — ${fio2}% não é uma delas.`);
  } else if (fluxo == null) {
    return { erro: `${NOME_DISPOSITIVO[d]}: informe o fluxo em L/min.`, avisos };
  }
  if (d === "cateter" && fluxo > 6) avisos.push("Cateter nasal acima de 6 L/min quase não aumenta a FiO₂ e resseca a mucosa — considere máscara.");
  if (d === "mascara" && fluxo < 5) avisos.push("Máscara simples abaixo de 5 L/min deixa o paciente reinalar CO₂.");
  if (d === "reservatorio" && fluxo < 10) avisos.push("Máscara com reservatório abaixo de 10 L/min deixa a bolsa colabar.");
  if (alvo == null) avisos.push("Sem SpO₂ alvo, a enfermagem não tem por onde ajustar nem desmamar o oxigênio.");
  return { erro: null, avisos };
}

/** A descrição do item de gasoterapia — o que aparece na prescrição. */
export function descricaoDaGasoterapia({ o2_dispositivo } = {}) {
  const nome = NOME_DISPOSITIVO[o2_dispositivo];
  return nome ? `Oxigênio — ${nome.toLowerCase()}` : "Oxigênio";
}

// ── MONTAR O ITEM ───────────────────────────────────────────

export const FREQUENCIAS = [
  { label: "1x/dia", dia: 1 }, { label: "12/12h (2x)", dia: 2 }, { label: "8/8h (3x)", dia: 3 },
  { label: "6/6h (4x)", dia: 4 }, { label: "4/4h (6x)", dia: 6 }, { label: "Dose única", dia: 1 },
  { label: "Contínuo", dia: null, continuo: true },
  { label: "Se necessário (SN)", dia: null, sn: true },
];

/** O formulário vazio — o que a tela começa e para onde volta depois de adicionar. */
export const FORMULARIO_VAZIO = {
  tipo: "medicamento", medicamento_id: "", descricao: "", dose_valor: "", dose_unidade: "mg",
  via: "VO", frequencia: "6/6h (4x)", duracao_dias: "", observacao: "", condicao_sos: "",
  diluir: false, diluicao: DILUENTES[0], aditivos: "", volume_ml: "", tempo_valor: "", tempo_unidade: "h", vazao_ml_h: "",
  o2_dispositivo: "cateter", o2_fluxo_l_min: "", o2_fio2: "", spo2_alvo: "",
};

/**
 * O que cada tipo pede ao trocar no formulário — soro é EV e corre; O₂ é
 * inalatório e contínuo; o resto volta ao padrão do formulário.
 *
 * 🔴 TODO TIPO DEVOLVE VIA E FREQUÊNCIA. Devolver {} para os outros deixava
 * a via do anterior no lugar: trocar de Gasoterapia para Cuidado prescrevia
 * "Compressa fria · INAL · contínuo" (visto na caminhada do demo, 06/12).
 */
export function padraoDoTipo(tipo) {
  if (tipo === "solucao") return { via: "EV", frequencia: "12/12h (2x)" };
  if (tipo === "gasoterapia") return { via: "INAL", frequencia: "Contínuo" };
  return { via: FORMULARIO_VAZIO.via, frequencia: FORMULARIO_VAZIO.frequencia };
}

function minutosDo(f) {
  const v = num(f.tempo_valor);
  if (v == null) return null;
  return f.tempo_unidade === "min" ? v : v * 60;
}

/**
 * Do formulário ao item do rascunho. `{ item, erro, avisos }` — com erro, o
 * item não entra.
 *
 * 🔴 A VAZÃO NÃO É DIGITADA QUANDO PODE SER CALCULADA. Volume e tempo dão a
 * vazão; o texto que a enfermagem lê (`velocidade_infusao`) sai da mesma
 * conta. Dois campos digitados separadamente divergem — e aí qual vale?
 */
export function montarItem(f = {}, { medById = {} } = {}) {
  const fr = FREQUENCIAS.find(x => x.label === f.frequencia);
  const se_necessario = !!fr?.sn;
  const avisos = [];
  const base = {
    tipo: f.tipo || "medicamento",
    via: f.via || null, frequencia: f.frequencia || null, frequencia_dia: fr?.dia ?? null,
    se_necessario, continuo: !!fr?.continuo,
    condicao_sos: se_necessario ? (String(f.condicao_sos || "").trim() || null) : null,
    duracao_dias: num(f.duracao_dias),
    observacao: String(f.observacao || "").trim() || null,
  };
  if (se_necessario && !base.condicao_sos) avisos.push("Se necessário sem condição: diga quando (se dor? se febre? a partir de quanto?).");

  const infusao = () => {
    const r = calcularInfusao({ volume_ml: f.volume_ml, tempo_infusao_min: minutosDo(f), vazao_ml_h: f.vazao_ml_h });
    avisos.push(...r.avisos);
    if (r.erro) return { erro: r.erro };
    return {
      campos: {
        diluicao: f.diluicao || null, volume_ml: num(f.volume_ml),
        tempo_infusao_min: r.tempo_infusao_min, vazao_ml_h: r.vazao_ml_h,
        velocidade_infusao: textoDaVazao(r),
      },
    };
  };

  if (base.tipo === "solucao") {
    if (!f.diluicao) return { item: null, erro: "Escolha a solução.", avisos };
    const r = infusao();
    if (r.erro) return { item: null, erro: r.erro, avisos };
    const aditivos = String(f.aditivos || "").trim();
    return { item: { ...base, medicamento_id: null, descricao: aditivos ? `${f.diluicao} + ${aditivos}` : f.diluicao,
                     dose: null, dose_valor: null, dose_unidade: null, ...r.campos }, erro: null, avisos };
  }

  if (base.tipo === "gasoterapia") {
    const g = conferirGasoterapia(f);
    avisos.push(...g.avisos);
    if (g.erro) return { item: null, erro: g.erro, avisos };
    return { item: { ...base, medicamento_id: null, descricao: descricaoDaGasoterapia(f),
                     dose: null, dose_valor: null, dose_unidade: null,
                     o2_dispositivo: f.o2_dispositivo, o2_fluxo_l_min: num(f.o2_fluxo_l_min),
                     o2_fio2: num(f.o2_fio2), spo2_alvo: num(f.spo2_alvo) }, erro: null, avisos };
  }

  const med = base.tipo === "medicamento" && f.medicamento_id ? medById[f.medicamento_id] : null;
  const descricao = med ? med.nome : String(f.descricao || "").trim();
  if (!descricao) return { item: null, erro: base.tipo === "medicamento" ? "Escolha o medicamento." : "Escreva a descrição.", avisos };
  const item = {
    ...base, medicamento_id: med ? Number(f.medicamento_id) : null, descricao,
    dose: f.dose_valor ? `${f.dose_valor} ${f.dose_unidade}` : null,
    dose_valor: num(f.dose_valor), dose_unidade: f.dose_valor ? f.dose_unidade : null,
  };
  // Só EV: a caixa "Diluir" some quando a via muda, e o que não está na tela
  // não pode entrar no item.
  if (base.tipo === "medicamento" && f.diluir && f.via === "EV") {
    const r = infusao();
    if (r.erro) return { item: null, erro: r.erro, avisos };
    Object.assign(item, r.campos);
  }
  return { item, erro: null, avisos };
}

// ── A LINHA DO ITEM ─────────────────────────────────────────

/**
 * A linha de detalhe de qualquer item, para a prescrição, o rascunho e a
 * ADEP. Só entra o que existe — "undefined · EV" é pior que nada.
 */
export function resumoDoItem(item = {}) {
  const i = item || {};
  const partes = [];
  if (i.tipo === "gasoterapia" || i.tipo === "oxigenoterapia") {
    if (i.o2_fluxo_l_min != null) partes.push(`${String(i.o2_fluxo_l_min).replace(".", ",")} L/min`);
    if (i.o2_fio2 != null) partes.push(`FiO₂ ${i.o2_fio2}%`);
    if (i.spo2_alvo != null) partes.push(`alvo SpO₂ ≥ ${i.spo2_alvo}%`);
  } else {
    if (i.dose) partes.push(i.dose);
    if (i.volume_ml != null) partes.push(`${i.volume_ml} mL${i.diluicao && i.tipo !== "solucao" ? ` em ${i.diluicao}` : ""}`);
    if (i.via) partes.push(i.via);
    if (i.tempo_infusao_min != null && !i.continuo) partes.push(`em ${textoDoTempo(i.tempo_infusao_min)}`);
    const vaz = i.velocidade_infusao || textoDaVazao({ vazao_ml_h: i.vazao_ml_h });
    if (vaz) partes.push(vaz);
  }
  // "Se necessário (SN) · SN: se dor" diz a mesma coisa duas vezes.
  if (i.continuo) partes.push("contínuo");
  else if (i.se_necessario && i.condicao_sos) partes.push(`SN: ${i.condicao_sos}`);
  else if (i.frequencia) partes.push(i.frequencia);
  return partes.join(" · ");
}
