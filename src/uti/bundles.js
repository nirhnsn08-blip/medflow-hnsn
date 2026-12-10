// ═══════════════════════════════════════════════════════════
// BUNDLES E METAS DO DIA — o checklist da visita
//
// Bundle é um pacote pequeno de medidas que só funciona TODO JUNTO: fazer
// cinco de sete não dá 71% do benefício, dá quase nada. Por isso a
// conformidade de bundle é "tudo ou nada" por leito, e não a média dos
// itens — e é por isso que medir errado faz o serviço achar que está em
// 85% quando está em 40%.
//
// ── O QUE MUDA AQUI EM RELAÇÃO AO CHECKLIST DE PAPEL ────────
//
// 1. 🔴 TRÊS ESTADOS, NÃO DOIS: sim, não, e NÃO SE APLICA.
//
//    Cabeceira a 30–45° não se aplica a paciente em prona, nem a quem tem
//    coluna instável. Contar isso como não conformidade PUNE O CUIDADO
//    CORRETO — e o serviço aprende que preencher direito piora o
//    indicador, que é a maneira mais rápida de matar um checklist.
//
//    Conformidade = conformes ÷ APLICÁVEIS. O "não se aplica" sai do
//    denominador; o em branco NÃO sai, porque em branco é pendência.
//
// 2. O BUNDLE SÓ APARECE SE O DISPOSITIVO ESTÁ LÁ. Bundle de PAV em
//    paciente que não está no ventilador não é 0% de conformidade: é
//    bundle que não se aplica. A tela encolhe sozinha para o que é daquele
//    leito, e é isso que faz a enfermeira conseguir fechar dez leitos na
//    passagem de plantão em vez de rolar setenta perguntas.
//
// 3. "NÃO" PEDE MOTIVO. Um "não" sem motivo é um dado que ninguém pode
//    usar; com motivo, viram as três causas que resolvem metade dos casos.
//
// Sem rede, sem React.
// ═══════════════════════════════════════════════════════════

/**
 * Os bundles.
 *
 * `exigeDispositivo` amarra o bundle ao dispositivo do dia: sem ele, o
 * bundle inteiro é "não se aplica". `itens` são as perguntas, e
 * `podeNaoSeAplicar` marca as que admitem a terceira resposta.
 */
export const BUNDLES = [
  {
    chave: "pav",
    nome: "Prevenção de PAV",
    sub: "Pneumonia associada à ventilação",
    exigeDispositivo: "vm",
    norma: "Bundle de VM — Anvisa / IHI",
    itens: [
      { chave: "cabeceira",    rotulo: "Cabeceira elevada a 30–45°", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Prona, choque com instabilidade, coluna instável ou pós-operatório que contraindique." },
      { chave: "higiene_oral", rotulo: "Higiene oral com clorexidina nas últimas 12 h" },
      { chave: "despertar",    rotulo: "Interrupção diária da sedação (despertar) avaliada", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Bloqueio neuromuscular, hipertensão intracraniana, estado de mal convulsivo." },
      { chave: "extubacao",    rotulo: "Possibilidade de extubação avaliada hoje" },
      { chave: "cuff",         rotulo: "Pressão do cuff entre 20 e 30 cmH₂O, aferida" },
      { chave: "profilaxia_tev", rotulo: "Profilaxia de tromboembolismo prescrita", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Sangramento ativo, plaquetopenia grave ou anticoagulação plena." },
      { chave: "profilaxia_ulcera", rotulo: "Profilaxia de úlcera de estresse prescrita", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Sem fator de risco (dieta plena e sem coagulopatia)." },
      { chave: "circuito",     rotulo: "Circuito do ventilador sem condensado e trocado conforme rotina" },
    ],
  },
  {
    chave: "cvc",
    nome: "Prevenção de IPCS",
    sub: "Infecção de corrente sanguínea por cateter central",
    exigeDispositivo: "cvc",
    norma: "Bundle de CVC — Anvisa",
    itens: [
      { chave: "necessidade", rotulo: "Necessidade do cateter reavaliada hoje" },
      { chave: "curativo",    rotulo: "Curativo íntegro, limpo e datado" },
      { chave: "sem_sinais",  rotulo: "Sítio sem hiperemia, dor ou secreção" },
      { chave: "conexoes",    rotulo: "Conexões desinfetadas antes de cada manipulação" },
      { chave: "equipos",     rotulo: "Equipos dentro do prazo de troca" },
    ],
  },
  {
    chave: "svd",
    nome: "Prevenção de ITU",
    sub: "Infecção urinária por cateter vesical",
    exigeDispositivo: "svd",
    norma: "Bundle de cateter vesical — Anvisa",
    itens: [
      { chave: "necessidade", rotulo: "Necessidade do cateter reavaliada hoje" },
      { chave: "sistema_fechado", rotulo: "Sistema de drenagem fechado e sem desconexão" },
      { chave: "bolsa_abaixo", rotulo: "Bolsa abaixo do nível da bexiga, sem tocar o chão" },
      { chave: "fluxo_livre", rotulo: "Sem dobras no circuito, fluxo livre" },
      { chave: "higiene_meatal", rotulo: "Higiene do meato realizada no turno" },
    ],
  },
  {
    chave: "fast_hug",
    nome: "FAST HUG",
    sub: "As sete perguntas da visita diária",
    // Este não exige dispositivo: vale para TODO paciente de UTI.
    norma: "Vincent, 2005",
    itens: [
      { chave: "feeding",    rotulo: "F — Nutrição: via definida e meta calórica em curso", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Jejum indicado para procedimento nas próximas horas." },
      { chave: "analgesia",  rotulo: "A — Analgesia: dor avaliada por escala e controlada" },
      { chave: "sedacao",    rotulo: "S — Sedação: RASS na meta prescrita", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Paciente sem sedação contínua." },
      { chave: "tev",        rotulo: "T — Profilaxia de tromboembolismo", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Sangramento ativo ou anticoagulação plena." },
      { chave: "head",       rotulo: "H — Cabeceira elevada", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Prona ou instabilidade que contraindique." },
      { chave: "ulcera",     rotulo: "U — Profilaxia de úlcera de estresse", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Sem fator de risco." },
      { chave: "glicemia",   rotulo: "G — Glicemia entre 140 e 180 mg/dL" },
    ],
  },
  {
    chave: "mobilizacao",
    nome: "Mobilização precoce",
    sub: "Contra a fraqueza adquirida na UTI",
    itens: [
      { chave: "avaliado",   rotulo: "Mobilidade avaliada hoje (escala IMS)" },
      { chave: "fisio",      rotulo: "Fisioterapia motora realizada no turno", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Instabilidade hemodinâmica, hipertensão intracraniana ou fratura instável." },
      { chave: "sentou",     rotulo: "Saiu do leito ou sentou à beira do leito", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Contraindicação clínica registrada." },
      { chave: "forca",      rotulo: "Força muscular avaliada (MRC) nesta semana", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Paciente não desperto ou não cooperativo (RASS ≤ −1)." },
    ],
  },
  {
    chave: "pele",
    nome: "Prevenção de lesão por pressão",
    sub: "A UTI é onde a LPP acontece",
    itens: [
      { chave: "braden",     rotulo: "Braden aplicado nas últimas 24 h" },
      { chave: "mudanca",    rotulo: "Mudança de decúbito a cada 2 h registrada", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Instabilidade que contraindique a mudança, com registro." },
      { chave: "superficie", rotulo: "Superfície de redistribuição de pressão em uso" },
      { chave: "pele_seca",  rotulo: "Pele limpa, seca e hidratada" },
      { chave: "calcaneos",  rotulo: "Calcâneos aliviados do colchão" },
      { chave: "dispositivos", rotulo: "Pontos de apoio de dispositivos conferidos (tubo, máscara, oxímetro, sonda)" },
    ],
  },
  {
    chave: "delirium",
    nome: "Prevenção de delirium",
    sub: "O pacote ABCDEF não farmacológico",
    itens: [
      { chave: "rastreado",  rotulo: "CAM-ICU aplicado hoje" },
      { chave: "orientacao", rotulo: "Paciente reorientado (dia, lugar, motivo da internação)", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Paciente não desperto." },
      { chave: "oculos",     rotulo: "Óculos e aparelho auditivo disponíveis, se usa", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Não faz uso." },
      { chave: "ciclo",      rotulo: "Ciclo dia-noite preservado (luz de dia, penumbra e silêncio à noite)" },
      { chave: "familia",    rotulo: "Família presente ou contactada hoje" },
      { chave: "sem_contencao", rotulo: "Sem contenção mecânica, ou com reavaliação registrada", podeNaoSeAplicar: true,
        naoSeAplicaQuando: "Não está contido." },
    ],
  },
];

export const POR_CHAVE = Object.fromEntries(BUNDLES.map(b => [b.chave, b]));

/** As três respostas possíveis. */
export const SIM = "sim";
export const NAO = "nao";
export const NA = "na";          // não se aplica

/**
 * Os bundles que se aplicam a UM leito hoje.
 *
 * 🔴 É a função que faz o checklist caber na passagem de plantão: um
 * paciente extubado, sem central e sem sonda vê 4 bundles em vez de 7, e
 * os que ele vê são os dele.
 */
export function bundlesDoLeito(dia = {}) {
  return BUNDLES.filter(b => !b.exigeDispositivo || dia[b.exigeDispositivo] === true);
}

/**
 * Conformidade de UM bundle.
 *
 * `aplicaveis` exclui os itens marcados "não se aplica". `conforme` é
 * TUDO OU NADA: bundle é pacote, e 5 de 7 não vale 71% do benefício.
 * `pendentes` são os itens em branco — e eles NÃO contam como conformes.
 */
export function avaliarBundle(bundle, respostas = {}) {
  if (!bundle) return null;
  const itens = bundle.itens.map(i => {
    const r = respostas[i.chave];
    const resposta = r === SIM || r === NAO || r === NA ? r : null;
    return {
      ...i, resposta,
      motivo: respostas[`${i.chave}_motivo`] || null,
      // "Não se aplica" numa pergunta que não admite é dado inválido, não
      // uma dispensa: a tela não deveria oferecer, e se oferecer, o motor
      // trata como pendência.
      invalido: resposta === NA && !i.podeNaoSeAplicar,
    };
  });

  const naoSeAplica = itens.filter(i => i.resposta === NA && !i.invalido);
  const aplicaveis = itens.filter(i => !naoSeAplica.includes(i));
  const conformes = aplicaveis.filter(i => i.resposta === SIM);
  const naoConformes = aplicaveis.filter(i => i.resposta === NAO);
  const pendentes = aplicaveis.filter(i => i.resposta == null || i.invalido);
  const semMotivo = naoConformes.filter(i => !i.motivo);

  // Bundle inteiro "não se aplica" quando TODOS os itens aplicáveis saíram.
  if (aplicaveis.length === 0) {
    return {
      bundle, itens, conforme: null, naoSeAplica, aplicaveis, conformes: [], naoConformes: [], pendentes: [],
      percentual: null, completo: true,
      porQue: "Nenhum item deste bundle se aplica a este paciente hoje.",
    };
  }

  const completo = pendentes.length === 0;
  return {
    bundle, itens, naoSeAplica, aplicaveis, conformes, naoConformes, pendentes, semMotivo,
    // 🔴 `conforme` é null enquanto houver pendência: "nada reprovou
    // ainda" não é "está conforme". Mesmo princípio do checklist de
    // extubação em ventilacao.js.
    conforme: completo ? naoConformes.length === 0 : null,
    completo,
    percentual: Math.round((conformes.length / aplicaveis.length) * 100),
    porQue: completo
      ? (naoConformes.length === 0
          ? `Bundle completo: ${conformes.length} de ${aplicaveis.length} itens aplicáveis, todos conformes.`
          : `${naoConformes.length} item(ns) não conforme(s): ${naoConformes.map(i => i.rotulo).join("; ")}.`)
      : `Faltam ${pendentes.length} de ${aplicaveis.length} itens aplicáveis.`,
  };
}

/**
 * CONFORMIDADE DA UNIDADE num período — o indicador que vai para a reunião.
 *
 * ⚠️ Conta "tudo ou nada" POR LEITO-DIA, e separa os leito-dia que não
 * chegaram a ser preenchidos. Média de percentual por item daria um número
 * sempre mais bonito e sem significado: nenhum paciente recebe "85% de
 * bundle".
 */
export function conformidadeDaUnidade(registros, chaveBundle) {
  const b = POR_CHAVE[chaveBundle];
  if (!b) return null;
  let aplicavel = 0, conformes = 0, naoConformes = 0, incompletos = 0;
  const falhasPorItem = {};

  for (const reg of registros || []) {
    const dia = reg?.dia_registro || reg || {};
    if (b.exigeDispositivo && dia[b.exigeDispositivo] !== true) continue;
    const r = avaliarBundle(b, reg?.respostas?.[chaveBundle] || reg?.respostas || {});
    if (!r || r.conforme === null && r.completo) continue;    // bundle todo não aplicável
    aplicavel++;
    if (!r.completo) { incompletos++; continue; }
    if (r.conforme) conformes++;
    else {
      naoConformes++;
      for (const i of r.naoConformes) falhasPorItem[i.chave] = (falhasPorItem[i.chave] || 0) + 1;
    }
  }

  const avaliados = conformes + naoConformes;
  return {
    bundle: b,
    leitoDiasAplicaveis: aplicavel,
    leitoDiasAvaliados: avaliados,
    incompletos,
    conformes, naoConformes,
    // null, nunca zero: sem leito-dia avaliado não há conformidade.
    percentual: avaliados > 0 ? Math.round((conformes / avaliados) * 100) : null,
    confiavel: incompletos === 0 && avaliados > 0,
    // Os itens que mais falham — é o que dá conduta, em vez de um número.
    maioresFalhas: Object.entries(falhasPorItem)
      .map(([chave, n]) => ({ chave, n, rotulo: b.itens.find(i => i.chave === chave)?.rotulo || chave }))
      .sort((a, c) => c.n - a.n),
    porQue: avaliados === 0
      ? `Nenhum leito-dia com o bundle de ${b.nome} completo no período${incompletos ? ` (${incompletos} ficaram incompletos)` : ""}.`
      : `${conformes} de ${avaliados} leito-dias conformes${incompletos ? `; ${incompletos} incompletos ficaram FORA da conta` : ""}.`,
  };
}
