// ═══════════════════════════════════════════════════════════
// DIAGNÓSTICOS E LISTA DE PROBLEMAS
//
// O item "Diagnóstico" do prontuário do Tasy, sobre `pep_condicoes` — a
// tabela da pep-fase1 que a farmácia e a regra da sonda já liam e nenhuma
// tela escrevia (ver supabase/migracao-pep-condicoes-diagnostico.sql).
//
// 🔴 NADA AQUI É ATUALIZADO. Confirmar a hipótese, resolver o problema,
// descartar, corrigir um CID digitado errado: tudo é uma LINHA NOVA que
// aponta para a anterior (`corrige_id`). A lista que vale é a ponta de cada
// cadeia — o mesmo desenho de `pep_alergias`.
//
// Puro: sem tela e sem banco. A tela é Diagnosticos.jsx.
// ═══════════════════════════════════════════════════════════

import { naoDeuParaLer } from "../util/leitura.js";

/** As categorias, na ordem em que a lista as mostra. As duas primeiras são as que a tela registra. */
export const CATEGORIAS = [
  { chave: "diagnostico", rotulo: "Diagnósticos" },
  { chave: "comorbidade", rotulo: "Comorbidades e antecedentes" },
  { chave: "precaucao", rotulo: "Precauções" },
  { chave: "dispositivo", rotulo: "Dispositivos" },
  { chave: "limitacao", rotulo: "Limitações" },
  { chave: "risco", rotulo: "Riscos" },
  { chave: "habito", rotulo: "Hábitos" },
  { chave: "historico_cirurgico", rotulo: "Cirurgias prévias" },
];
export const CATEGORIAS_REGISTRAVEIS = [
  { chave: "diagnostico", rotulo: "Diagnóstico" },
  { chave: "comorbidade", rotulo: "Comorbidade / antecedente" },
];

export const CERTEZAS = { hipotese: "Hipótese", confirmado: "Confirmado" };
export const SITUACOES = { ativa: "Ativo", resolvida: "Resolvido", descartada: "Descartado", inativa: "Inativo" };
export const GRAVIDADES = ["leve", "moderada", "grave"];

const texto = v => (v == null ? "" : String(v).trim());

// ── CID ─────────────────────────────────────────────────────

/** CID-10 como o resto do sistema grava: maiúsculo, sem ponto. "j18.9" → "J189". `null` se vazio. */
export function normalizarCid(cid) {
  const t = String(cid ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return t || null;
}

/** Letra, dois dígitos e a subcategoria opcional — a mesma regra do banco (`pep_cond_cid_ck`). */
export const cidValido = cid => /^[A-Z][0-9]{2}[0-9]?$/.test(cid || "");

/** Para ler: "J189" → "J18.9". */
export function formatarCid(cid) {
  const c = normalizarCid(cid);
  if (!c) return "";
  return c.length === 4 ? `${c.slice(0, 3)}.${c[3]}` : c;
}

// ── A LISTA QUE VALE ────────────────────────────────────────

/** A ponta de cada cadeia de correções: o registro que ninguém corrigiu depois. */
export function condicoesVigentes(registros) {
  const lista = Array.isArray(registros) ? registros : [];
  const corrigidos = new Set(lista.map(r => r.corrige_id).filter(Boolean));
  return lista.filter(r => !corrigidos.has(r.id));
}

/** Ativo é o que ainda existe. Linha antiga sem situação conta como ativa (é o padrão da coluna). */
export const estaAtiva = r => (r?.situacao || "ativa") === "ativa";

const maisNovoPrimeiro = (a, b) => String(b.criado_em || "").localeCompare(String(a.criado_em || ""));

/**
 * A lista para a tela.
 *
 * `{ falhou, ativos: [{ chave, rotulo, itens }], encerrados, total }`.
 *
 * 🔴 `falhou` quando a leitura falhou: a tela NÃO pode dizer "nenhum
 * diagnóstico registrado" sobre uma lista que não leu — e nem oferecer o
 * registro, porque registraria de novo o que já está lá.
 */
export function listaDeProblemas(registros, { episodioId = null } = {}) {
  if (naoDeuParaLer(registros)) return { falhou: true, ativos: [], encerrados: [], total: 0 };
  const vigentes = condicoesVigentes(registros).map(r => ({
    ...r,
    cidTexto: formatarCid(r.cid),
    // Só diagnóstico: a diabetes registrada hoje não "é desta internação" —
    // ela só foi anotada nela.
    nestaInternacao: r.categoria === "diagnostico" && episodioId != null && r.episodio_id === episodioId,
  }));
  const ativos = vigentes.filter(estaAtiva);
  const conhecidas = new Set(CATEGORIAS.map(c => c.chave));
  const grupos = [...CATEGORIAS, { chave: "_outras", rotulo: "Outros registros" }]
    .map(c => ({
      ...c,
      itens: ativos
        .filter(r => (c.chave === "_outras" ? !conhecidas.has(r.categoria) : r.categoria === c.chave))
        .sort(maisNovoPrimeiro),
    }))
    .filter(g => g.itens.length);
  const encerrados = vigentes.filter(r => !estaAtiva(r)).sort(maisNovoPrimeiro);
  return { falhou: false, ativos: grupos, encerrados, total: ativos.length };
}

/**
 * O que se pode fazer com um registro ativo.
 *
 * Hipótese se confirma ou se descarta — "resolver" uma hipótese não diz se
 * ela era verdade. O confirmado (e a comorbidade) se resolve.
 */
export function acoesDe(r) {
  if (!r || !estaAtiva(r)) return [];
  if (r.categoria === "diagnostico" && r.certeza === "hipotese") return ["confirmar", "descartar", "corrigir"];
  if (r.categoria === "diagnostico" || r.categoria === "comorbidade") return ["resolver", "corrigir"];
  // As outras categorias vêm de outros fluxos; aqui só se leem.
  return [];
}

export const ROTULO_ACAO = { confirmar: "Confirmar", descartar: "Descartar", resolver: "Resolver", corrigir: "Corrigir" };

// ── REGISTRAR ───────────────────────────────────────────────

export const FORMULARIO_VAZIO = {
  categoria: "diagnostico", cid: "", descricao: "", certeza: "", inicio: "", gravidade: "", observacao: "",
};

/**
 * `{ erros, avisos }`. Com erro, não grava.
 *
 * `ativos` é a lista vigente do paciente — serve para avisar repetição.
 * `hoje` é "AAAA-MM-DD" local.
 */
export function validarCondicao(f = {}, { ativos = [], hoje, ignorarId = null } = {}) {
  const erros = [];
  const avisos = [];
  const categoria = texto(f.categoria);
  const cid = normalizarCid(f.cid);
  const descricao = texto(f.descricao);

  if (!CATEGORIAS_REGISTRAVEIS.some(c => c.chave === categoria)) erros.push("Escolha se é diagnóstico ou comorbidade.");
  if (descricao.length < 3) erros.push("Descreva o diagnóstico (ex.: Pneumonia adquirida na comunidade).");
  if (cid && !cidValido(cid)) erros.push(`CID "${texto(f.cid)}" não é um CID-10: use a letra e dois números, ex.: J18 ou J18.9.`);
  // Hipótese ou confirmado é escolha, não padrão: um padrão "confirmado"
  // transformaria toda suspeita da admissão em diagnóstico firmado.
  if (categoria === "diagnostico" && !CERTEZAS[texto(f.certeza)]) erros.push("Diga se é hipótese ou diagnóstico confirmado.");
  if (texto(f.gravidade) && !GRAVIDADES.includes(texto(f.gravidade))) erros.push("Gravidade: leve, moderada ou grave.");
  const inicio = texto(f.inicio);
  if (inicio && !/^\d{4}-\d{2}-\d{2}$/.test(inicio)) erros.push("Data de início inválida.");
  else if (inicio && hoje && inicio > hoje) erros.push("A data de início está no futuro.");

  const outros = (Array.isArray(ativos) ? ativos : []).filter(r => r.id !== ignorarId);
  const repetido = outros.find(r =>
    (cid && normalizarCid(r.cid) === cid) ||
    (descricao && texto(r.descricao).toLowerCase() === descricao.toLowerCase()));
  if (repetido) {
    avisos.push(`Já está na lista: ${[formatarCid(repetido.cid), repetido.descricao].filter(Boolean).join(" — ")}.`);
  }
  return { erros, avisos };
}

/** Do formulário à linha nova. Vazio vira `null` — "não preenchido" não é "preenchido em branco". */
export function dadosDaCondicao(f = {}, { episodioId = null } = {}) {
  const categoria = texto(f.categoria);
  return {
    categoria,
    descricao: texto(f.descricao),
    cid: normalizarCid(f.cid),
    certeza: categoria === "diagnostico" ? texto(f.certeza) || null : null,
    situacao: "ativa",
    inicio: texto(f.inicio) || null,
    gravidade: texto(f.gravidade) || null,
    observacao: texto(f.observacao) || null,
    episodio_id: episodioId,
  };
}

/** O registro de volta no formulário, para corrigir. */
export function formularioDe(r = {}) {
  return {
    categoria: r.categoria || "diagnostico",
    cid: formatarCid(r.cid),
    descricao: r.descricao || "",
    certeza: r.certeza || "",
    inicio: r.inicio || "",
    gravidade: r.gravidade || "",
    observacao: r.observacao || "",
  };
}

// ── MUDAR (sempre uma linha nova) ───────────────────────────

/**
 * A linha que muda um registro: `{ dados, erro }`.
 *
 *   confirmar  hipótese → confirmado
 *   descartar  hipótese → descartada, com data de fim
 *   resolver   → resolvida, com data de fim
 *   corrigir   os campos de `formulario`; o MOTIVO é obrigatório — é a
 *              única mudança que diz "o registro anterior estava errado"
 *
 * Copia o que não muda — inclusive a internação de origem: o problema
 * continua tendo nascido onde nasceu.
 */
export function dadosDaMudanca(anterior, acao, { motivo = "", formulario = null, hoje, ativos = [] } = {}) {
  if (!anterior?.id) return { dados: null, erro: "Registro sem identificação — recarregue a tela." };
  if (!acoesDe(anterior).includes(acao)) return { dados: null, erro: "Esta mudança não vale para este registro." };
  const base = {
    categoria: anterior.categoria,
    descricao: anterior.descricao,
    cid: normalizarCid(anterior.cid),
    certeza: anterior.certeza ?? null,
    situacao: "ativa",
    inicio: anterior.inicio ?? null,
    fim: null,
    gravidade: anterior.gravidade ?? null,
    observacao: anterior.observacao ?? null,
    episodio_id: anterior.episodio_id ?? null,
    corrige_id: anterior.id,
  };
  const m = texto(motivo);
  if (acao === "confirmar") {
    return { dados: { ...base, certeza: "confirmado", motivo_correcao: m || "Diagnóstico confirmado" }, erro: null };
  }
  if (acao === "descartar") {
    return { dados: { ...base, situacao: "descartada", fim: hoje || null, motivo_correcao: m || "Hipótese descartada" }, erro: null };
  }
  if (acao === "resolver") {
    return { dados: { ...base, situacao: "resolvida", fim: hoje || null, motivo_correcao: m || "Resolvido" }, erro: null };
  }
  // corrigir
  if (!m) return { dados: null, erro: "Diga o que estava errado — a correção fica no histórico do paciente." };
  const v = validarCondicao(formulario || {}, { ativos, hoje, ignorarId: anterior.id });
  if (v.erros.length) return { dados: null, erro: v.erros.join(" ") };
  const novo = dadosDaCondicao(formulario, { episodioId: anterior.episodio_id ?? null });
  return { dados: { ...base, ...novo, corrige_id: anterior.id, motivo_correcao: m }, erro: null };
}

/** O texto que cada mudança grava quando ninguém escreve observação — repeti-lo na tela não diz nada. */
const MOTIVOS_PADRAO = new Set(["Diagnóstico confirmado", "Hipótese descartada", "Resolvido"]);

/**
 * A linha de detalhe de um registro: "Confirmado · moderada · desde 03/12/2026".
 *
 * "Hipótese" não entra: a marca HIPÓTESE já está ao lado do nome. E o
 * motivo da última mudança entra quando alguém o ESCREVEU — sem isso, a
 * correção de um CID errado não deixava vestígio nenhum na tela (visto na
 * caminhada do demo, 07/12).
 */
export function detalheDe(r = {}, fmtData = d => d) {
  const partes = [];
  if (r.categoria === "diagnostico" && r.certeza === "confirmado") partes.push(CERTEZAS.confirmado);
  if (r.gravidade) partes.push(r.gravidade);
  if (r.inicio) partes.push(`desde ${fmtData(r.inicio)}`);
  if (!estaAtiva(r)) {
    partes.push(SITUACOES[r.situacao] || r.situacao);
    if (r.fim) partes.push(`em ${fmtData(r.fim)}`);
  }
  const motivo = texto(r.motivo_correcao);
  if (r.corrige_id && motivo && !MOTIVOS_PADRAO.has(motivo)) partes.push(`última mudança: ${motivo}`);
  return partes.join(" · ");
}
