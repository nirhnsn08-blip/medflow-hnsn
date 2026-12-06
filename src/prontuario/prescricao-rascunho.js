// ═══════════════════════════════════════════════════════════
// A PRESCRIÇÃO DA INTERNAÇÃO "SEM LIBERAR" — as regras, sem tela
//
// Saiu da auditoria de 03/12/2026 (Valentrax × Tasy): no Tasy a prescrição
// é montada "sem liberar" (só o autor vê, muda e descarta) e depois
// LIBERADA, quando vira registro definitivo. E quem represcreve o dia
// seguinte começa COPIANDO a de ontem, não digitando tudo de novo.
//
// O banco guarda o rascunho (`pep_prescricao_rascunhos`, só do autor) e
// libera numa transação (`pep_liberar_prescricao`). Aqui ficam as decisões
// que a tela toma e que precisam de teste: o que se copia, o que conta como
// repetido, e quando o rascunho ficou para trás.
// ═══════════════════════════════════════════════════════════

import { prescricaoVigente } from "../clinico/prontuario.js";

/**
 * O que NÃO se copia de um item da prescrição anterior: o que diz respeito
 * à prescrição de ONTEM, não ao que foi prescrito. Copiar `prescricao_id`
 * faria o item novo apontar para a prescrição antiga; `estado` é derivado
 * dos eventos pela tela; o resto o banco carimba ao liberar.
 *
 * ⚠️ LISTA DO QUE FICA DE FORA, E NÃO DO QUE ENTRA, de propósito: coluna
 * clínica nova (a diluição, a condição do SOS, quando ganharem campo na
 * tela) passa a ser copiada sem ninguém lembrar de acrescentá-la aqui.
 * Esquecer uma coluna numa lista do que entra seria a diluição sumindo da
 * prescrição de amanhã sem aviso.
 */
export const FORA_DA_COPIA = ["id", "prescricao_id", "episodio_id", "prontuario", "ordem", "usuario", "criado_em", "estado", "copiado"];

/** O item da prescrição anterior pronto para entrar no rascunho, marcado como cópia. */
export function itemCopiado(item) {
  const novo = {};
  for (const [c, v] of Object.entries(item || {})) if (!FORA_DA_COPIA.includes(c) && v !== undefined) novo[c] = v;
  // A marca fica no rascunho para a tela dizer "copiado — revise". Ao
  // liberar, o banco ignora chave que não é coluna.
  novo.copiado = true;
  return novo;
}

/** O que faz dois itens serem "o mesmo" para efeito de não copiar duas vezes. */
const chaveDoItem = i => [
  i?.medicamento_id != null ? `m${i.medicamento_id}` : `d${String(i?.descricao || "").trim().toLowerCase()}`,
  String(i?.dose || "").trim().toLowerCase(),
  i?.via || "",
  i?.frequencia || "",
].join("|");

/**
 * Copia os itens ATIVOS da prescrição anterior para o rascunho.
 *
 * 🔴 SÓ OS ATIVOS. Quem chama passa `itensAtivos(...)`: o antibiótico
 * suspenso ontem não volta hoje porque alguém clicou em "copiar". É o
 * mesmo motivo pelo qual a farmácia não dispensa item suspenso.
 *
 * ⚠️ O que JÁ ESTÁ no rascunho não entra de novo: clicar duas vezes em
 * "copiar" não pode dobrar a dipirona. "O mesmo" é mesmo medicamento (ou
 * descrição), dose, via e frequência — mudar a dose faz dele outro item,
 * e aí os dois aparecem e o médico decide.
 */
export function copiarAnterior(atuais, anteriores) {
  const lista = Array.isArray(atuais) ? [...atuais] : [];
  const vistos = new Set(lista.map(chaveDoItem));
  let copiados = 0, repetidos = 0;
  for (const it of Array.isArray(anteriores) ? anteriores : []) {
    const k = chaveDoItem(it);
    if (vistos.has(k)) { repetidos++; continue; }
    vistos.add(k);
    lista.push(itemCopiado(it));
    copiados++;
  }
  return { itens: lista, copiados, repetidos };
}

/**
 * O rascunho ficou para trás? Ele nasce em cima da prescrição vigente
 * daquele momento (`base_prescricao_id`). Se a vigente agora é outra,
 * alguém liberou uma prescrição enquanto o rascunho estava aberto — e
 * liberar o rascunho substituiria a do colega sem que o autor a visse.
 *
 * Recebe a lista de prescrições LIDA AGORA, não a da tela: a da tela pode
 * ter horas.
 */
export function rascunhoDesatualizado(rascunho, prescricoesAgora) {
  const vigente = prescricaoVigente(prescricoesAgora);
  const base = rascunho?.base_prescricao_id ?? null;
  const atual = vigente?.id ?? null;
  return { desatualizado: String(base) !== String(atual), vigente };
}
