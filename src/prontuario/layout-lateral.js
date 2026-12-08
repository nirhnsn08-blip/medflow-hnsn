// ═══════════════════════════════════════════════════════════
// O PRONTUÁRIO EM LISTA LATERAL DE ITENS
//
// Saiu da auditoria de telas de 03/12/2026 (Valentrax × Tasy). No Tasy, o
// prontuário é uma "árvore do paciente": itens à esquerda, um por tipo de
// registro, e o conteúdo à direita, com a barra do paciente sempre por cima.
// Quem vem do Tasy procura cada coisa NESSE lugar.
//
// Adotado como o ÚNICO layout em 03/12/2026, depois do protótipo atrás de
// chave. O layout de abas saiu: dois layouts são duas telas para manter.
//
// A regra combinada em 09/2026 vale aqui: copia-se do mercado o que o
// usuário já SABE (o lugar e o nome das coisas), não a tela densa.
//
// ⚠️ SÓ ENTRA NA LISTA O QUE EXISTE. O protótipo mostrava itens "planejados"
// desabilitados; num produto vendido a vários hospitais, item que não abre é
// promessa na tela. Cada item novo entra quando a tela dele existir.
// ═══════════════════════════════════════════════════════════

/**
 * Os itens do prontuário, em grupos, na ordem em que o plantão usa.
 *
 * `contagens` traz quantos registros cada item tem; `pendencias`, quantos
 * pedem ação. Item sem contagem conhecida não mostra número — zero e "não
 * sei" não são a mesma coisa.
 */
export function gruposDoProntuario({ contagens = {}, pendencias = {} } = {}) {
  const item = (chave, rotulo) => ({
    chave, rotulo,
    contagem: Number.isFinite(contagens[chave]) ? contagens[chave] : null,
    pendente: Number.isFinite(pendencias[chave]) && pendencias[chave] > 0 ? pendencias[chave] : 0,
  });
  return [
    { titulo: null, itens: [item("visao", "Resumo do paciente")] },
    { titulo: "Avaliação e registros", itens: [
      item("admissao", "Admissão (anamnese)"),
      item("diagnosticos", "Diagnósticos"),
      item("sinais", "Sinais vitais"),
      item("exames", "Exames"),
      item("escalas", "Escalas"),
      item("sae", "Plano de cuidados (SAE)"),
    ] },
    { titulo: "Medicação", itens: [
      item("prescricao", "Prescrição"),
      item("adep", "ADEP (24 h)"),
      item("reconciliacao", "Reconciliação"),
    ] },
    { titulo: "Histórico e saída", itens: [
      item("timeline", "Linha do tempo"),
      item("alta", "Alta"),
    ] },
  ];
}

/**
 * O texto da alergia para a barra do paciente: curto, mas sem esconder nada.
 *
 * ⚠️ A alergia que veio só do TEXTO do atendimento (`fonte: "legado"`) sai
 * marcada "a confirmar". A caixa antiga do Paciente 360 marcava com um
 * pontinho; a barra não pode perder a diferença entre o que foi registrado
 * e o que alguém digitou no campo livre do PS.
 */
export function textoDaAlergia(alergia) {
  if (alergia?.estado === "com_alergia") {
    return {
      tom: "alerta",
      texto: "Alergia: " + alergia.itens.map(a => a.rotulo
        + (a.gravidade ? ` (${a.gravidade})` : "")
        + (a.fonte === "legado" ? " — a confirmar" : "")).join(", "),
      detalhe: alergia.itens.map(a => [a.rotulo, a.manifestacao, a.quem && `registrado por ${a.quem}`,
        a.fonte === "legado" ? "do texto do atendimento, não confirmado" : null].filter(Boolean).join(" · ")).join("\n"),
    };
  }
  if (alergia?.estado === "nenhuma") return { tom: "ok", texto: "Nega alergias" };
  // "Sem registro" não é "não tem": a barra diz que ninguém perguntou.
  return { tom: "atencao", texto: "Alergias não avaliadas" };
}

/**
 * A segunda linha da barra: onde o paciente está e por quê.
 * Cada pedaço só entra se existir — "leito undefined" é pior que nada.
 */
export function linhaDoLocal({ leito, setor, dias, cid, motivo } = {}) {
  return [
    leito ? `leito ${leito}` : null,
    setor || null,
    Number.isFinite(dias) ? `${dias} dia(s) de internação` : null,
    cid ? `CID ${cid}` : null,
    motivo || null,
  ].filter(Boolean).join(" · ");
}
