// ═══════════════════════════════════════════════════════════
// PROTÓTIPO — O PRONTUÁRIO EM LISTA LATERAL DE ITENS
//
// Saiu da auditoria de telas de 03/12/2026 (Valentrax × Tasy). No Tasy, o
// prontuário é uma "árvore do paciente": itens à esquerda, um por tipo de
// registro, e o conteúdo à direita, com a barra do paciente sempre por cima.
// Quem vem do Tasy procura cada coisa NESSE lugar.
//
// ⚠️ É PROTÓTIPO, ATRÁS DE UMA CHAVE. O layout de abas continua o padrão; a
// lista lateral só aparece para quem escolher vê-la. A decisão de adotar é
// dos fundadores, depois de ver com dados reais.
//
// A regra combinada em 09/2026 vale aqui: copia-se do mercado o que o
// usuário já SABE (o lugar e o nome das coisas), não a tela densa.
// ═══════════════════════════════════════════════════════════

export const LAYOUTS = { ABAS: "abas", LATERAL: "lateral" };
const CHAVE = "valentrax.prontuario.layout";

/**
 * O layout que esta pessoa escolheu, neste navegador.
 *
 * ⚠️ Preferência de tela, e só isso: nada clínico passa por aqui. O
 * `localStorage` pode não existir (aba privada, armazenamento bloqueado), e
 * nesse caso vale o padrão — nunca um erro.
 */
export function lerLayout(armazenamento = globalThis.localStorage) {
  try {
    const v = armazenamento?.getItem(CHAVE);
    return v === LAYOUTS.LATERAL ? LAYOUTS.LATERAL : LAYOUTS.ABAS;
  } catch {
    return LAYOUTS.ABAS;
  }
}

export function gravarLayout(layout, armazenamento = globalThis.localStorage) {
  try { armazenamento?.setItem(CHAVE, layout); } catch { /* fica só nesta sessão */ }
}

/**
 * Os itens do prontuário, em grupos, na ordem em que o plantão usa.
 *
 * `contagens` traz quantos registros cada item tem; `pendencias`, quantos
 * pedem ação. Item sem contagem conhecida não mostra número — zero e "não
 * sei" não são a mesma coisa.
 *
 * Os PLANEJADOS aparecem desabilitados, com o nome que terão. Mostrar a
 * árvore inteira é o ponto do protótipo: quem avalia precisa ver onde cada
 * coisa vai ficar, inclusive o que ainda não existe.
 */
export function gruposDoProntuario({ contagens = {}, pendencias = {} } = {}) {
  const item = (chave, rotulo, extra = {}) => ({
    chave, rotulo,
    contagem: Number.isFinite(contagens[chave]) ? contagens[chave] : null,
    pendente: Number.isFinite(pendencias[chave]) && pendencias[chave] > 0 ? pendencias[chave] : 0,
    ...extra,
  });
  return [
    { titulo: null, itens: [item("visao", "Resumo do paciente")] },
    { titulo: "Avaliação e registros", itens: [
      item("admissao", "Admissão (anamnese)"),
      item("sinais", "Sinais vitais"),
      item("escalas", "Escalas"),
      item("sae", "Plano de cuidados (SAE)"),
    ] },
    { titulo: "Medicação", itens: [
      item("prescricao", "Prescrição"),
      item("reconciliacao", "Reconciliação"),
    ] },
    { titulo: "Histórico e saída", itens: [
      item("timeline", "Linha do tempo"),
      item("alta", "Alta"),
    ] },
    { titulo: "Planejado", planejado: true, itens: [
      item("exames", "Exames", { planejado: true, nota: "o banco já aceita exame do internado; falta a tela" }),
      item("diagnosticos", "Diagnósticos e problemas", { planejado: true, nota: "hoje só o CID principal" }),
      item("dispositivos", "Dispositivos", { planejado: true, nota: "sondas, cateteres e drenos" }),
      item("balanco", "Balanço hídrico", { planejado: true, nota: "hoje só no alojamento da Maternidade" }),
    ] },
  ];
}

/** O texto da alergia para a barra do paciente: curto, mas sem esconder nada. */
export function textoDaAlergia(alergia) {
  if (alergia?.estado === "com_alergia") {
    return {
      tom: "alerta",
      texto: "Alergia: " + alergia.itens.map(a => a.rotulo + (a.gravidade ? ` (${a.gravidade})` : "")).join(", "),
    };
  }
  if (alergia?.estado === "nenhuma") return { tom: "ok", texto: "Nega alergias" };
  // "Sem registro" não é "não tem": a barra diz que ninguém perguntou.
  return { tom: "atencao", texto: "Alergias não avaliadas" };
}
