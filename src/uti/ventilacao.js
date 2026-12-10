// ═══════════════════════════════════════════════════════════
// VENTILAÇÃO MECÂNICA — parâmetros, proteção pulmonar e desmame
//
// O sistema já sabia uma coisa sobre ventilação: `pep_sinais_vitais`
// guardava `suporte_o2` como TEXTO, com "VM" sendo um dos valores
// possíveis. Serve para saber que o paciente está no ventilador. Não serve
// para saber se ele está sendo ventilado BEM.
//
// ── OS TRÊS NÚMEROS QUE DECIDEM, E QUE NINGUÉM GUARDA ──────
//
// 1. 🔴 VOLUME CORRENTE POR KG DE PESO PREDITO — nunca por peso real.
//
//    É o erro de UTI mais caro que existe num sistema de informação.
//    Ventilação protetora é 6 mL/kg, e o "kg" é o PESO PREDITO (calculado
//    da ALTURA e do sexo), porque o pulmão não engorda. Um paciente de
//    1,60 m e 120 kg tem pulmão de 1,60 m: o peso predito dele é 52 kg, e
//    6 mL/kg são 312 mL. Quem usa o peso real prescreve 720 mL — mais que
//    o DOBRO — e isso é lesão induzida pelo ventilador, com mortalidade
//    associada (ARDSNet, 2000).
//
//    O Tasy e o MV guardam o volume corrente em mL. Em mL está certo e não
//    informa nada: 450 mL é protetor num homem de 1,80 m e é agressivo numa
//    mulher de 1,55 m. Aqui o número aparece SEMPRE dividido pelo peso
//    predito, e a tela cobra a altura em vez de cair no peso real.
//
// 2. PRESSÃO DE DISTENSÃO (driving pressure) = Pplatô − PEEP.
//    É o parâmetro ventilatório mais associado a mortalidade na SDRA
//    (Amato et al., 2015), e sai de duas medidas que o ventilador já
//    mostra. Mesmo assim quase nenhum prontuário a calcula.
//
// 3. ÍNDICE DE TOBIN (f/VC) — o que diz se dá para extubar.
//
// ── A REGRA DE SEMPRE ───────────────────────────────────────
//
// Parâmetro não anotado não vale zero. PEEP zero é uma escolha ventilatória
// (e uma escolha ruim na maioria dos casos); PEEP em branco é PEEP em
// branco. Toda função devolve `null` com motivo.
//
// Sem rede, sem React.
// ═══════════════════════════════════════════════════════════

export const MODOS = [
  { chave: "vcv",  rotulo: "VCV — volume controlado",      invasivo: true,  controlaVolume: true },
  { chave: "pcv",  rotulo: "PCV — pressão controlada",      invasivo: true,  controlaVolume: false },
  { chave: "psv",  rotulo: "PSV — pressão de suporte",      invasivo: true,  controlaVolume: false, espontaneo: true },
  { chave: "simv", rotulo: "SIMV — mandatória intermitente",invasivo: true,  controlaVolume: true },
  { chave: "pcv_vg",rotulo: "PRVC / PCV-VG — volume garantido", invasivo: true, controlaVolume: true },
  { chave: "vni",  rotulo: "VNI — ventilação não invasiva", invasivo: false, espontaneo: true },
  { chave: "cpap", rotulo: "CPAP",                          invasivo: false, espontaneo: true },
  { chave: "tubo_t",rotulo: "Tubo T / nebulização",         invasivo: true,  espontaneo: true },
];

const num = v => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * PESO PREDITO (ARDSNet) a partir da ALTURA e do sexo.
 *
 *   homem:  50,0 + 0,91 × (altura_cm − 152,4)
 *   mulher: 45,5 + 0,91 × (altura_cm − 152,4)
 *
 * ⚠️ `sexo` aceita "M"/"F"/"masculino"/"feminino". Sexo não informado NÃO
 * cai num padrão: a diferença entre as duas fórmulas é de 4,5 kg, que em
 * 6 mL/kg são 27 mL por respiração — e o sistema não vai chutar isso.
 */
export function pesoPredito(alturaCm, sexo) {
  const a = num(alturaCm);
  if (a == null || a < 100 || a > 250) {
    return { valor: null, porQue: a == null ? "Altura não informada — o peso predito vem da ALTURA, não do peso da balança." : "Altura fora da faixa plausível (100–250 cm)." };
  }
  const s = String(sexo || "").trim().toLowerCase()[0];
  if (s !== "m" && s !== "f") {
    return { valor: null, porQue: "Sexo não informado. As duas fórmulas diferem em 4,5 kg, o que em 6 mL/kg são 27 mL por respiração — não há padrão para chutar." };
  }
  const base = s === "m" ? 50 : 45.5;
  const valor = Math.round((base + 0.91 * (a - 152.4)) * 10) / 10;
  return {
    valor,
    porQue: `${s === "m" ? "Homem" : "Mulher"} de ${a} cm. O pulmão não engorda: o peso predito sai da altura, e é por ele que se calcula o volume corrente.`,
  };
}

/**
 * VOLUME CORRENTE POR KG DE PESO PREDITO, com o semáforo da proteção
 * pulmonar.
 *
 *   ≤ 6,0 mL/kg  → protetor (meta do ARDSNet)
 *   6,1 – 8,0    → aceitável fora de SDRA, revisar
 *   > 8,0        → agressivo
 */
export function volumeCorrentePorKg(volumeMl, alturaCm, sexo) {
  const vc = num(volumeMl);
  const pp = pesoPredito(alturaCm, sexo);
  if (vc == null) return { valor: null, nivel: null, pesoPredito: pp.valor, porQue: "Volume corrente não anotado." };
  if (pp.valor == null) return { valor: null, nivel: null, pesoPredito: null, porQue: pp.porQue };

  const porKg = Math.round((vc / pp.valor) * 10) / 10;
  let nivel = "verde", classificacao = "protetor";
  if (porKg > 8)        { nivel = "vermelho"; classificacao = "agressivo"; }
  else if (porKg > 6)   { nivel = "amarelo";  classificacao = "acima da meta protetora"; }
  return {
    valor: porKg, nivel, classificacao, pesoPredito: pp.valor,
    sugestao6: Math.round(pp.valor * 6),
    sugestao8: Math.round(pp.valor * 8),
    porQue: `${vc} mL ÷ ${pp.valor} kg de peso predito. A meta protetora (6 mL/kg) seria ${Math.round(pp.valor * 6)} mL.`,
  };
}

/**
 * PRESSÃO DE DISTENSÃO = Pplatô − PEEP. Meta ≤ 15 cmH₂O.
 *
 * ⚠️ Só vale em modo CONTROLADO, com o paciente passivo. Em PSV ou VNI o
 * Pplatô medido não representa a pressão alveolar, e calcular ali daria um
 * número tranquilizador e falso.
 */
export function pressaoDistensao({ pplato, peep, modo } = {}) {
  const pl = num(pplato), pe = num(peep);
  if (pl == null || pe == null) {
    return { valor: null, nivel: null, porQue: "Falta Pplatô ou PEEP. Nenhum dos dois vale zero por omissão: PEEP zero é uma escolha ventilatória." };
  }
  const m = MODOS.find(x => x.chave === modo);
  if (m && m.espontaneo) {
    return {
      valor: null, nivel: null,
      porQue: `Em ${m.rotulo} o paciente respira por conta: o Pplatô medido não representa a pressão alveolar, então a pressão de distensão não se aplica aqui.`,
    };
  }
  const valor = Math.round((pl - pe) * 10) / 10;
  let nivel = "verde";
  if (valor > 15) nivel = "vermelho";
  else if (valor > 13) nivel = "amarelo";
  return {
    valor, nivel,
    porQue: `Pplatô ${pl} − PEEP ${pe}. Meta ≤ 15 cmH₂O — é o parâmetro ventilatório mais associado a mortalidade na SDRA.`,
  };
}

/** Complacência estática = VC ÷ (Pplatô − PEEP), em mL/cmH₂O. */
export function complacencia({ volume_corrente, pplato, peep } = {}) {
  const vc = num(volume_corrente);
  const dp = pressaoDistensao({ pplato, peep });
  if (vc == null || dp.valor == null || dp.valor <= 0) {
    return { valor: null, porQue: dp.valor == null ? dp.porQue : "Volume corrente não anotado." };
  }
  const valor = Math.round((vc / dp.valor) * 10) / 10;
  let nivel = "verde";
  if (valor < 30) nivel = "vermelho";
  else if (valor < 40) nivel = "amarelo";
  return { valor, nivel, porQue: `${vc} mL ÷ ${dp.valor} cmH₂O de pressão de distensão.` };
}

/**
 * RELAÇÃO PaO₂/FiO₂ com a classificação de Berlim da SDRA.
 *
 * ⚠️ A classificação de Berlim EXIGE PEEP ≥ 5 cmH₂O. Abaixo disso a
 * relação baixa pode ser só PEEP insuficiente, e chamar de SDRA grave o
 * que é PEEP de 3 troca um ajuste de ventilador por um diagnóstico.
 */
export function relacaoPF({ pao2, fio2, peep } = {}) {
  const p = num(pao2), f = num(fio2), pe = num(peep);
  if (p == null || f == null || f <= 0) return { valor: null, classificacao: null, porQue: "Falta PaO₂ ou FiO₂ — a relação vem da gasometria." };
  const fracao = f > 1 ? f / 100 : f;
  const valor = Math.round(p / fracao);
  if (pe != null && pe < 5) {
    return {
      valor, classificacao: null, nivel: "amarelo",
      porQue: `Relação ${valor}, mas a classificação de Berlim exige PEEP ≥ 5 cmH₂O e a PEEP está em ${pe}. A relação baixa pode ser PEEP insuficiente, não SDRA.`,
    };
  }
  let classificacao = null, nivel = "verde";
  if (valor <= 100)      { classificacao = "SDRA grave";    nivel = "vermelho"; }
  else if (valor <= 200) { classificacao = "SDRA moderada"; nivel = "laranja"; }
  else if (valor <= 300) { classificacao = "SDRA leve";     nivel = "amarelo"; }
  return { valor, classificacao, nivel, porQue: `PaO₂ ${p} ÷ FiO₂ ${fracao}.` };
}

/**
 * ÍNDICE DE TOBIN (f/VC) — rápida e superficial é respiração que não
 * sustenta. Abaixo de 105 sugere desmame bem-sucedido (Yang & Tobin, 1991).
 *
 * `volume_corrente` em mL (o índice usa litros; a conversão é aqui, para
 * ninguém digitar 0,35 numa tela que pede mL).
 */
export function indiceTobin({ fr, volume_corrente } = {}) {
  const f = num(fr), vc = num(volume_corrente);
  if (f == null || vc == null || vc <= 0) {
    return { valor: null, nivel: null, porQue: "Falta a frequência respiratória ou o volume corrente ESPONTÂNEO do paciente." };
  }
  const valor = Math.round(f / (vc / 1000));
  const nivel = valor < 105 ? "verde" : "vermelho";
  return {
    valor, nivel,
    favoravel: valor < 105,
    porQue: `FR ${f} ÷ VC ${(vc / 1000).toFixed(2)} L. Abaixo de 105 sugere desmame bem-sucedido; acima, respiração rápida e superficial.`,
  };
}

/**
 * CRITÉRIOS DE ELEGIBILIDADE PARA O TESTE DE RESPIRAÇÃO ESPONTÂNEA.
 *
 * Checklist antes de extubar: cada item é uma pergunta objetiva, e o que
 * não foi respondido conta como PENDENTE, não como atendido. É a diferença
 * entre "elegível" e "nada reprovou ainda".
 */
export const CRITERIOS_TRE = [
  { chave: "causa_resolvida", rotulo: "Causa da intubação resolvida ou em resolução" },
  { chave: "pf_150",          rotulo: "PaO₂/FiO₂ ≥ 150 com PEEP ≤ 8 e FiO₂ ≤ 0,40" },
  { chave: "hemodinamica",    rotulo: "Hemodinâmica estável, sem vasopressor em dose alta" },
  { chave: "desperta",        rotulo: "Desperta ao estímulo e tem tosse eficaz" },
  { chave: "sem_sedacao",     rotulo: "Sem sedação contínua, ou em dose mínima" },
  { chave: "sem_acidose",     rotulo: "Sem acidose respiratória descompensada" },
  { chave: "equilibrio",      rotulo: "Sem distúrbio hidroeletrolítico ou metabólico grave" },
];

export function elegivelParaTre(respostas = {}) {
  const reprovados = [], pendentes = [];
  for (const c of CRITERIOS_TRE) {
    const v = respostas[c.chave];
    if (v === true) continue;
    if (v === false) reprovados.push(c);
    else pendentes.push(c);
  }
  if (reprovados.length) {
    return { elegivel: false, reprovados, pendentes, porQue: `${reprovados.length} critério(s) não atendido(s): ${reprovados.map(c => c.rotulo).join("; ")}.` };
  }
  if (pendentes.length) {
    return {
      elegivel: null, reprovados, pendentes,
      porQue: `Falta responder ${pendentes.length} critério(s). "Nada reprovou ainda" não é "está elegível": ${pendentes.map(c => c.rotulo).join("; ")}.`,
    };
  }
  return { elegivel: true, reprovados: [], pendentes: [], porQue: "Os sete critérios foram atendidos — paciente elegível ao teste de respiração espontânea." };
}

/**
 * Leitura completa de um registro de ventilação, para a tela montar o card
 * de um leito sem repetir conta nenhuma.
 */
export function lerVentilacao(reg = {}, paciente = {}) {
  const modo = MODOS.find(m => m.chave === reg.modo) || null;
  return {
    modo,
    vcPorKg: volumeCorrentePorKg(reg.volume_corrente, paciente.altura_cm ?? reg.altura_cm, paciente.sexo ?? reg.sexo),
    distensao: pressaoDistensao({ pplato: reg.pplato, peep: reg.peep, modo: reg.modo }),
    complacencia: complacencia(reg),
    pf: relacaoPF(reg),
    tobin: indiceTobin(reg),
  };
}
