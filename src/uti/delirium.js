// ═══════════════════════════════════════════════════════════
// CAM-ICU — rastreio de delirium na UTI
//
// Não está no catálogo de escalas (`clinico/escalas-catalogo.js`) porque não
// é soma nem valor: é um ALGORITMO de quatro aspectos com uma condição de
// aplicabilidade. Somar os quatro daria um número sem significado clínico.
//
//   Delirium  =  (Aspecto 1 E Aspecto 2) E (Aspecto 3 OU Aspecto 4)
//
//   1. Início agudo OU curso flutuante do estado mental
//   2. Desatenção (teste de atenção — > 2 erros)
//   3. Nível de consciência alterado (RASS diferente de 0)
//   4. Pensamento desorganizado (> 1 erro nas perguntas + comando)
//
// ── 🔴 O ERRO QUE ESTE ARQUIVO IMPEDE ──────────────────────
//
// Paciente em sedação profunda (RASS −4 ou −5) NÃO RESPONDE a estímulo
// verbal. O teste de atenção não pode ser feito — e aí, no sistema que
// trata "não respondeu" como "não errou", o aspecto 2 sai NEGATIVO e o
// CAM-ICU inteiro sai NEGATIVO.
//
// O prontuário passa a registrar "sem delirium" para quem está em coma
// medicamentoso. O serviço acha que tem prevalência baixa de delirium, não
// investiga, não ajusta sedação — e a prevalência baixa era só o
// instrumento sendo aplicado em quem não podia respondê-lo.
//
// Aqui RASS ≤ −4 devolve "NÃO AVALIÁVEL", que é um terceiro resultado, e
// não um negativo. É o mesmo princípio dos dispositivo-dia em
// `indicadores.js`: ausência de leitura não é leitura negativa.
//
// Referência: Ely et al., CAM-ICU (2001); versão brasileira validada por
// Gusmao-Flores et al. (2011). Sem rede, sem React.
// ═══════════════════════════════════════════════════════════

export const ASPECTOS = [
  {
    chave: "agudo",
    titulo: "Aspecto 1 — início agudo ou curso flutuante",
    pergunta: "Houve mudança aguda do estado mental em relação ao basal, OU o comportamento oscilou nas últimas 24 h (incluindo variação do RASS ou do Glasgow)?",
    comoAferir: "Pergunte à família ou compare com a evolução de ontem. Flutuação conta mesmo que agora esteja calmo.",
  },
  {
    chave: "desatencao",
    titulo: "Aspecto 2 — desatenção",
    pergunta: "No teste de atenção, o paciente cometeu MAIS DE 2 erros?",
    comoAferir: "Letras: diga “A-B-A-D-B-A-D-A-A-Y” e peça que aperte sua mão a cada “A”. Erro = apertar em outra letra ou não apertar no “A”. Se não consegue falar, use as 5 figuras.",
    exigeResposta: true,
  },
  {
    chave: "consciencia",
    titulo: "Aspecto 3 — nível de consciência alterado",
    pergunta: "O RASS atual é diferente de zero?",
    comoAferir: "Vem do RASS da mesma aferição — não se digita duas vezes.",
    derivadoDoRass: true,
  },
  {
    chave: "pensamento",
    titulo: "Aspecto 4 — pensamento desorganizado",
    pergunta: "Houve MAIS DE 1 erro nas quatro perguntas somadas ao comando?",
    comoAferir: "1) Uma pedra flutua na água? 2) Existem peixes no mar? 3) Um quilo pesa mais que dois quilos? 4) Pode-se usar um martelo para bater um prego? Comando: “levante estes dois dedos” e depois “faça o mesmo com a outra mão”.",
    exigeResposta: true,
  },
];

/** RASS a partir do qual o paciente não responde ao estímulo verbal. */
export const RASS_NAO_AVALIAVEL = -4;

/**
 * O aspecto 3 não se digita: ele É o RASS. Pedir duas vezes a mesma
 * informação é como o prontuário passa a ter duas verdades.
 */
export function aspecto3DoRass(rass) {
  if (rass == null || rass === "" || Number.isNaN(Number(rass))) return null;
  return Number(rass) !== 0;
}

/**
 * Avalia o CAM-ICU.
 *
 * Devolve `{ resultado, positivo, avaliavel, porQue, aspectos }`, onde
 * `resultado` é um de:
 *
 *   "positivo"      → delirium presente
 *   "negativo"      → rastreio feito e negativo
 *   "nao_avaliavel" → RASS ≤ −4: o paciente não responde (NÃO é negativo)
 *   "incompleto"    → falta responder algum aspecto necessário
 *
 * 🔴 `positivo` é `null` quando não é "positivo" nem "negativo". Quem usar
 * `if (!r.positivo)` para dizer "sem delirium" vai estar errado, e é por
 * isso que não existe um booleano único aqui.
 */
export function avaliarCamIcu({ rass, agudo, desatencao, pensamento } = {}) {
  const r = rass == null || rass === "" ? null : Number(rass);

  if (r != null && !Number.isNaN(r) && r <= RASS_NAO_AVALIAVEL) {
    return {
      resultado: "nao_avaliavel", positivo: null, avaliavel: false,
      porQue: `RASS ${r >= 0 ? "+" : ""}${r}: o paciente não responde ao estímulo verbal, então o teste de atenção não pode ser aplicado. Reavaliar quando a sedação for aliviada — isto NÃO é "sem delirium".`,
      aspectos: { agudo: null, desatencao: null, consciencia: null, pensamento: null },
    };
  }

  const a3 = aspecto3DoRass(r);
  const aspectos = {
    agudo: booleanoOuNulo(agudo),
    desatencao: booleanoOuNulo(desatencao),
    consciencia: a3,
    pensamento: booleanoOuNulo(pensamento),
  };

  if (aspectos.agudo == null || aspectos.desatencao == null) {
    return {
      resultado: "incompleto", positivo: null, avaliavel: true,
      porQue: "Os aspectos 1 e 2 são obrigatórios: sem os dois, o algoritmo não conclui nada.",
      aspectos,
    };
  }

  // Sem 1 E 2, o algoritmo encerra negativo — e não precisa de 3 nem 4.
  if (!(aspectos.agudo && aspectos.desatencao)) {
    return {
      resultado: "negativo", positivo: false, avaliavel: true,
      porQue: aspectos.agudo
        ? "Aspecto 2 (desatenção) ausente: sem desatenção não há delirium."
        : "Aspecto 1 (início agudo / curso flutuante) ausente: sem ele não há delirium.",
      aspectos,
    };
  }

  // Com 1 e 2 presentes, falta saber se 3 OU 4. O 3 vem do RASS; se o RASS
  // não foi aferido e o 4 não foi respondido, não dá para concluir.
  if (aspectos.consciencia == null && aspectos.pensamento == null) {
    return {
      resultado: "incompleto", positivo: null, avaliavel: true,
      porQue: "Aspectos 1 e 2 presentes. Falta o RASS (aspecto 3) ou as perguntas do aspecto 4 para concluir.",
      aspectos,
    };
  }

  const terceiroOuQuarto = aspectos.consciencia === true || aspectos.pensamento === true;
  if (terceiroOuQuarto) {
    return {
      resultado: "positivo", positivo: true, avaliavel: true,
      porQue: `Aspectos 1 e 2 presentes, mais o ${aspectos.consciencia ? "3 (consciência alterada)" : "4 (pensamento desorganizado)"}. CAM-ICU POSITIVO.`,
      aspectos,
    };
  }

  // Nem 3 nem 4 — mas só é negativo se os DOIS foram de fato avaliados.
  if (aspectos.consciencia === false && aspectos.pensamento === false) {
    return {
      resultado: "negativo", positivo: false, avaliavel: true,
      porQue: "Aspectos 1 e 2 presentes, mas nem o 3 nem o 4. CAM-ICU negativo.",
      aspectos,
    };
  }
  return {
    resultado: "incompleto", positivo: null, avaliavel: true,
    porQue: aspectos.pensamento == null
      ? "RASS zero (aspecto 3 ausente): o aspecto 4 precisa ser respondido para concluir."
      : "Falta o RASS para avaliar o aspecto 3.",
    aspectos,
  };
}

function booleanoOuNulo(v) {
  if (v === true || v === false) return v;
  return null;                      // "" , null , undefined , "sim" textual
}

/**
 * Quem precisa ser reavaliado — a lista de trabalho do turno.
 *
 * Inclui, de propósito, os NÃO AVALIÁVEIS: são justamente os pacientes em
 * que o delirium passa batido, e esquecê-los é como o indicador fica bonito.
 */
export function pendentesDeCamIcu(leitos, ultimas, agoraMs = Date.now(), horas = 12) {
  const pend = [];
  for (const l of leitos || []) {
    if (!l?.prontuario) continue;
    const u = (ultimas || {})[l.prontuario];
    if (!u) { pend.push({ ...l, motivo: "nunca rastreado", desde: null }); continue; }
    const t = new Date(u.aferido_em).getTime();
    const venceu = !Number.isNaN(t) && agoraMs - t >= horas * 3600 * 1000;
    if (u.resultado === "nao_avaliavel") {
      pend.push({ ...l, motivo: "estava não avaliável — rastrear ao aliviar a sedação", desde: u.aferido_em });
    } else if (u.resultado === "incompleto") {
      pend.push({ ...l, motivo: "rastreio incompleto", desde: u.aferido_em });
    } else if (venceu) {
      pend.push({ ...l, motivo: `último rastreio há mais de ${horas} h`, desde: u.aferido_em });
    }
  }
  return pend;
}
