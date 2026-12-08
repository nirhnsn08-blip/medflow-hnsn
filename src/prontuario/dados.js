// ═══════════════════════════════════════════════════════════
// PRONTUÁRIO DO INTERNADO — camada de dados
//
// Só acesso ao banco. A lógica de derivação vive em
// `src/clinico/prontuario.js` (funções puras, testadas); a interface, em
// `ProntuarioInternado.jsx`. Separado assim porque cada camada erra de um
// jeito diferente e se conserta de um jeito diferente.
//
// Toda escrita é INSERT. Não há update nem delete de registro clínico:
// o RLS do banco recusa, e a correção se faz por novo registro com
// `corrige_id`.
//
// TODO INSERT DO PEP PASSA POR AQUI — inclusive os que a tela poderia
// fazer sozinha. Não é preciosismo arquitetural: enquanto a Anamnese
// montava o próprio `body`, ela gravava em quatro colunas que não existem
// (`tipo`, `historia_doenca`, `antecedentes`, `medicacoes_uso`) e o banco
// recusava o registro inteiro. Ninguém percebeu porque o erro só aparecia
// no console. Com a escrita concentrada aqui, `contrato-banco.test.js`
// confere cada chave contra `supabase/auditoria-banco.sql` e essa classe
// de erro não passa mais.
// ═══════════════════════════════════════════════════════════

import { assinaturaDe } from "../clinico/papeis.js";
import { listaLida } from "../util/leitura.js";
import { carregarAlergiasDoPaciente } from "../clinico/alergias-dados.js";

/**
 * Autoria congelada dentro do registro: nome e conselho de quem assinou,
 * como estavam NO MOMENTO do registro.
 *
 * Congelar é deliberado (REQUISITOS-PEP.md, fase 1, item 2): exibir um
 * registro de 2027 fazendo join com a tabela de usuários mostraria o
 * conselho de hoje — e o profissional pode ter mudado de número, de nome
 * ou ter saído do hospital.
 *
 * `campoNome` existe porque as tabelas não convergiram: a prescrição chama
 * quem assina de `prescritor_nome`, a administração de `executor_nome`, e
 * as demais de `profissional_nome`.
 */
function assinatura(user, campoNome = "profissional_nome") {
  const a = assinaturaDe(user);
  return {
    [campoNome]: a.profissional_nome,
    conselho: a.conselho,
    registro_conselho: a.registro_conselho,
    usuario: a.profissional_nome,
  };
}

/**
 * Carrega o prontuário do episódio ativo do paciente.
 * `sb` é o sbFetch do App.jsx, injetado para esta camada não depender dele.
 */
export async function carregarProntuario(sb, prontuario) {
  const p = encodeURIComponent(prontuario);
  const [episodios, alergias, condicoes, pacientes] = await Promise.all([
    sb(`pep_episodios?prontuario=eq.${p}&select=*&order=admissao_em.desc`).catch(() => []),
    // Pela PESSOA, não pelo número: a alergia registrada antes de unificar
    // o prontuário não aparecia aqui — nem na prescrição, nem na pulseira.
    carregarAlergiasDoPaciente(sb, prontuario),
    // 🔴 null, e não []: a lista de problemas que não deu para ler não pode
    // virar "nenhum diagnóstico registrado" — nem desligar a regra da sonda.
    sb(`pep_condicoes?prontuario=eq.${p}&select=*&order=criado_em.desc`).catch(() => null),
    // A data de nascimento alimenta as regras de criança e de idoso do motor
    // de alertas. Sem ela o contexto ia com `idade: null` fixo, e nenhuma das
    // duas disparava para paciente internado.
    // Os campos de NOME servem só para a barra do paciente exibir como o
    // resto do sistema exibe (`comoExibir`: nome social primeiro, depois o de
    // registro; a coluna `iniciais` é recuo). O prontuário já é do módulo
    // `paciente`, que lê o cadastro.
    sb(`pacientes?prontuario=eq.${p}&select=prontuario,data_nascimento,iniciais,nome_completo,nome_social&limit=1`).catch(() => null),
  ]);
  const paciente = listaLida(pacientes)[0] || null;

  const eps = listaLida(episodios);
  const ativo = eps.find(e => (e.status || "aberto") === "aberto" && !e.alta_em) || null;
  // A lista de uso domiciliar é do PACIENTE: existe mesmo sem internação
  // aberta, e é justamente antes de internar que ela precisa estar à mão.
  const medicamentosUso = await sb(`pep_medicamentos_uso?prontuario=eq.${p}&select=*&order=criado_em.desc`).catch(() => []);

  if (!ativo) {
    return { episodios: eps, episodio: null, paciente, alergias: alergias || [], condicoes: listaLida(condicoes),
             medicamentosUso: listaLida(medicamentosUso), validacoesFarmacia: [],
             prescricoes: [], itens: [], eventos: [], administracoes: [], sinais: [], evolucoes: [],
             anotacoes: [], anamneses: [], reconciliacoes: [], reconciliacaoItens: [], sumarios: [],
             escalas: [], lpp: [], faixasEscalas: [],
             saeCatalogo: [], saeHistorico: [], saeDiagnosticos: [], saePrescricoes: [],
             saePrescricaoItens: [], saeChecagem: [], aprazamentos: [], rascunhos: [] };
  }

  const e = ativo.id;
  // 🔴🔴 A ORDEM DESTA LISTA E A DO `Promise.all` SÃO A MESMA COISA.
  //
  // Em 15/10/2026 eu acrescentei a consulta do aprazamento na POSIÇÃO 4 do
  // array e o nome `aprazamentos` no FIM da desestruturação. Resultado:
  // `administracoes` passou a receber os APRAZAMENTOS, `sinais` as
  // administrações, `evolucoes` os sinais vitais — tudo deslocado em um,
  // num prontuário. E a suíte ficou VERDE.
  //
  // ⚠️ Consulta nova entra NO FIM do array e o nome NO FIM desta lista.
  // Nunca no meio. E há teste (`carregarProntuario` com `sb` espião) que
  // confere nome por nome contra a tabela de origem.
  const [prescricoes, itens, eventos, administracoes, sinais, evolucoes, anotacoes, anamneses,
         reconciliacoes, reconciliacaoItens, sumarios, validacoesFarmacia, escalas, lpp, faixasEscalas,
         saeCatalogo, saeHistorico, saeDiagnosticos, saePrescricoes, saePrescricaoItens, saeChecagem,
         aprazamentos, rascunhos] = await Promise.all([
    sb(`pep_prescricoes?episodio_id=eq.${e}&select=*&order=criado_em.desc`).catch(() => []),
    sb(`pep_prescricao_itens?episodio_id=eq.${e}&select=*&order=ordem`).catch(() => []),
    sb(`pep_prescricao_eventos?episodio_id=eq.${e}&select=*&order=criado_em`).catch(() => []),
    // `null` no `.catch`, não `[]`: a ADEP precisa distinguir "nenhuma dose
    // dada" de "não consegui ler" — a primeira mostra "pendente", e quem vê
    // "pendente" administra.
    sb(`pep_administracoes?episodio_id=eq.${e}&select=*&order=criado_em.desc`).catch(() => null),
    sb(`pep_sinais_vitais?episodio_id=eq.${e}&select=*&order=aferido_em`).catch(() => []),
    sb(`pep_evolucoes?prontuario=eq.${p}&select=*&order=criado_em.desc`).catch(() => []),
    sb(`pep_anotacoes_enfermagem?episodio_id=eq.${e}&select=*&order=criado_em.desc`).catch(() => []),
    sb(`pep_anamneses?episodio_id=eq.${e}&select=*&order=criado_em.desc`).catch(() => []),
    // As três abaixo só existem depois da migração da fase 3. O `.catch`
    // já protegia as outras pela mesma razão: código pode chegar à Vercel
    // antes de alguém rodar o SQL no painel.
    sb(`pep_reconciliacoes?episodio_id=eq.${e}&select=*&order=criado_em.desc`).catch(() => []),
    sb(`pep_reconciliacao_itens?episodio_id=eq.${e}&select=*&order=ordem`).catch(() => []),
    sb(`pep_sumarios_alta?episodio_id=eq.${e}&select=*&order=criado_em.desc`).catch(() => []),
    // A avaliação da farmácia sobre a prescrição (tabela de 17/09/2026).
    // Quem prescreve precisa ver a ressalva e a pendência SEM ir à farmácia.
    sb(`farm_validacoes?episodio_id=eq.${e}&select=*&order=criado_em.desc`).catch(() => []),
    // Escalas de enfermagem + LPP (Tier 1 Fase 1a) + cortes globais de classificação.
    sb(`enf_escalas?episodio_id=eq.${e}&select=*&order=aferido_em.desc`).catch(() => []),
    sb(`enf_lesao_pressao?episodio_id=eq.${e}&select=*&order=criado_em.desc`).catch(() => []),
    sb(`enf_escala_faixas?select=*&order=ordem`).catch(() => []),
    // SAE / Processo de Enfermagem (Tier 1 Fase 1b): catálogo curado (global) +
    // registros do episódio (histórico, diagnósticos, prescrição, checagem).
    sb(`enf_sae_catalogo?select=*&order=ordem`).catch(() => []),
    sb(`enf_sae_historico?episodio_id=eq.${e}&select=*&order=criado_em.desc`).catch(() => []),
    sb(`enf_sae_diagnosticos?episodio_id=eq.${e}&select=*&order=criado_em.desc`).catch(() => []),
    sb(`enf_sae_prescricoes?episodio_id=eq.${e}&select=*&order=criado_em.desc`).catch(() => []),
    sb(`enf_sae_prescricao_itens?episodio_id=eq.${e}&select=*&order=ordem`).catch(() => []),
    sb(`enf_sae_checagem?episodio_id=eq.${e}&select=*&order=executado_em.desc`).catch(() => []),
    // 🔴 O APRAZAMENTO, E POR ÚLTIMO DE PROPÓSITO — ver o comentário sobre
    // a ORDEM logo acima da desestruturação.
    //
    // ⚠️ O `.catch` devolve `null`, não `[]`: `listaLida` marca a falha, e
    // a grade precisa distinguir "não foi aprazado" de "não consegui ler"
    // antes de derivar horário. Derivar em cima de ignorância é inventar.
    sb(`pep_aprazamentos?episodio_id=eq.${e}&select=*&order=previsto_para`).catch(() => null),
    // A prescrição "sem liberar" (12/2026). O RLS só devolve a de QUEM ESTÁ
    // LOGADO — não há filtro de usuário aqui porque não precisa haver, e a
    // tela não tem como pedir a de outra pessoa. `null` no `.catch`, como o
    // aprazamento: "você não tem rascunho" e "não consegui ver se tem" são
    // respostas diferentes, e a segunda não pode virar a primeira.
    sb(`pep_prescricao_rascunhos?episodio_id=eq.${e}&select=*`).catch(() => null),
  ]);

  // 🔴 ERA UM ATALHO LOCAL, e o atalho escondia a origem: para o censo
  // (scripts/cargas.mjs) `x` parecia parâmetro de uma função qualquer, e
  // as 21 listas do prontuário escapavam. `alergias` é uma delas — não ler
  // a lista de alergias e mostrar "sem alergia conhecida" é a pior frase
  // que esta tela pode dizer.
  const arr = listaLida;
  return {
    episodios: eps, episodio: ativo, paciente,
    alergias: arr(alergias), condicoes: arr(condicoes),
    prescricoes: arr(prescricoes), itens: arr(itens), eventos: arr(eventos),
    administracoes: arr(administracoes), sinais: arr(sinais),
    evolucoes: arr(evolucoes), anotacoes: arr(anotacoes), anamneses: arr(anamneses),
    medicamentosUso: arr(medicamentosUso),
    reconciliacoes: arr(reconciliacoes), reconciliacaoItens: arr(reconciliacaoItens),
    sumarios: arr(sumarios), validacoesFarmacia: arr(validacoesFarmacia),
    escalas: arr(escalas), lpp: arr(lpp), faixasEscalas: arr(faixasEscalas),
    saeCatalogo: arr(saeCatalogo), saeHistorico: arr(saeHistorico),
    saeDiagnosticos: arr(saeDiagnosticos), saePrescricoes: arr(saePrescricoes),
    saePrescricaoItens: arr(saePrescricaoItens), saeChecagem: arr(saeChecagem),
    // ⚠️ `listaLida` e NÃO `arr`: a marca de falha precisa chegar à grade.
    // Se a leitura não desceu, "não foi aprazado" e "não consegui ler" são
    // respostas diferentes — a primeira faz a tela derivar horário, e
    // derivar em cima de ignorância é inventar.
    aprazamentos: listaLida(aprazamentos),
    rascunhos: listaLida(rascunhos),
  };
}

/**
 * Abre o episódio de internação a partir do leito ocupado.
 * Idempotente na prática: quem chama confere antes se já existe aberto —
 * dois episódios abertos para o mesmo paciente seria erro clínico, não
 * apenas duplicidade de dado.
 */
export async function abrirEpisodio(sb, { prontuario, iniciais, leito, setor, cid, motivo }, user) {
  return sb("pep_episodios", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario, iniciais, tipo: "internacao", leito, setor,
      cid_principal: cid || null, motivo_internacao: motivo || null,
      admissao_em: new Date().toISOString(), status: "aberto",
      usuario: user?.name || null,
    }),
  });
}

/** Registra aferição de sinais vitais. Append-only. */
export async function registrarSinais(sb, episodio, sv, user) {
  return sb("pep_sinais_vitais", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      ...sv,
      aferido_em: sv.aferido_em || new Date().toISOString(),
      ...assinatura(user),
    }),
  });
}

/**
 * Registra anotação de enfermagem (fato pontual, distinto da evolução do turno).
 *
 * A coluna é `categoria` (eliminacoes | dieta | dor | intercorrencia | …),
 * não `tipo`. Enquanto esta função mandava `tipo`, o PostgREST recusava o
 * INSERT inteiro — a anotação simplesmente não era gravada.
 */
export async function registrarAnotacao(sb, episodio, { categoria, texto, intercorrencia, ocorrido_em }, user) {
  return sb("pep_anotacoes_enfermagem", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      categoria: categoria || "outro", texto,
      intercorrencia: !!intercorrencia,
      ocorrido_em: ocorrido_em || new Date().toISOString(),
      ...assinatura(user),
    }),
  });
}

/**
 * Registra a aplicação de uma escala de enfermagem (Braden, Morse, dor,
 * flebite, Fugulin, Glasgow, RASS). Append-only. O score e a classificação
 * chegam já calculados pela tela (motor escalas-enfermagem.js).
 */
export async function registrarEscala(sb, episodio, { tipo, itens, score, classificacao, nivel, sitio, aferido_em }, user) {
  const a = assinaturaDe(user);
  return sb("enf_escalas", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      tipo, itens: itens || {},
      score: score ?? null, classificacao: classificacao || null, nivel: nivel || null,
      sitio: sitio || null,
      aplicado_por: a.profissional_nome, conselho: a.conselho, registro_conselho: a.registro_conselho,
      categoria: user?.categoria || null,
      aferido_em: aferido_em || new Date().toISOString(),
    }),
  });
}

/**
 * Notifica uma lesão por pressão. `presente_admissao` (POA) separa a lesão que
 * o paciente TROUXE da ADQUIRIDA na unidade — base do indicador de LPP
 * adquirida. Append-only (evolução = novo registro).
 */
export async function registrarLesaoPressao(sb, episodio, { presente_admissao, local, estagio, medidas, descricao, status }, user) {
  const a = assinaturaDe(user);
  return sb("enf_lesao_pressao", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      presente_admissao: !!presente_admissao,
      local: local || null, estagio: estagio || null,
      medidas: medidas || null, descricao: descricao || null,
      status: status || "ativa",
      registrado_por: a.profissional_nome, conselho: a.conselho, registro_conselho: a.registro_conselho,
      categoria: user?.categoria || null,
    }),
  });
}

/**
 * Cria/atualiza um corte de classificação de escala (enf_escala_faixas).
 * Só ADM Master (a tela restringe). Diferente do resto do módulo, ESTE é
 * upsert por `id` — é configuração editável, não registro clínico imutável.
 */
export async function salvarFaixaEscala(sb, faixa, user) {
  return sb("enf_escala_faixas?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ ...faixa, usuario: user?.name || null, updated_at: new Date().toISOString() }),
  });
}

/**
 * Registra a admissão — anamnese médica, histórico de enfermagem ou
 * avaliação de outra categoria. Todos na mesma tabela, mudando `categoria`.
 */
export async function registrarAnamnese(sb, episodio, dados, user) {
  return sb("pep_anamneses", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      categoria: dados.categoria || "medica",
      queixa_principal: dados.queixa_principal || null,
      historia_doenca_atual: dados.historia_doenca_atual || null,
      antecedentes_pessoais: dados.antecedentes_pessoais || null,
      antecedentes_familiares: dados.antecedentes_familiares || null,
      medicamentos_em_uso: dados.medicamentos_em_uso || null,
      habitos: dados.habitos || null,
      alergias_relatadas: dados.alergias_relatadas || null,
      exame_fisico: dados.exame_fisico || null,
      sistemas: dados.sistemas || {},
      hipoteses_diagnosticas: dados.hipoteses_diagnosticas || null,
      conduta_inicial: dados.conduta_inicial || null,
      ...assinatura(user),
    }),
  });
}

/** Registra alergia do PACIENTE (não do episódio). */
/**
 * Grava um diagnóstico/condição — novo, ou a linha que muda um anterior
 * (`corrige_id`). Devolve a linha gravada.
 *
 * 🔴 Confere a linha devolvida: o PostgREST pode responder sem corpo e a
 * tela diria "registrado" sobre nada. E o índice único de `corrige_id`
 * recusa a segunda mudança do mesmo registro — alguém mudou antes.
 */
export async function registrarCondicao(sb, prontuario, dados, user) {
  const r = await sb("pep_condicoes", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ prontuario, ...dados, ...assinatura(user) }),
  });
  const linha = Array.isArray(r) ? r[0] : r;
  if (!linha?.id) {
    throw new Error(dados?.corrige_id
      ? "Não foi gravado. Se outra pessoa mudou este registro agora há pouco, recarregue a tela e veja a versão atual."
      : "Não foi gravado — o banco não confirmou o registro.");
  }
  return linha;
}

export async function registrarAlergia(sb, prontuario, alergia, user) {
  return sb("pep_alergias", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario, ...alergia,
      ...assinatura(user),
    }),
  });
}

/**
 * Assina uma prescrição: grava o cabeçalho e os itens.
 * Se houver prescrição anterior, `substitui_id` a aposenta — é o
 * "represcrever" do dia seguinte, sem alterar a de ontem.
 */
export async function assinarPrescricao(sb, episodio, { itens, tipo, observacao, substituiId }, user) {
  const agora = new Date().toISOString();
  const cab = await sb("pep_prescricoes", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      tipo: tipo || "medica",
      // data civil LOCAL: o banco roda em UTC e após as 21h no Brasil já
      // seria amanhã. Mesmo cuidado do todayStr() do App.jsx.
      data_referencia: dataLocalISO(),
      inicio_em: agora, assinada_em: agora,
      substitui_id: substituiId || null,
      observacao: observacao || null,
      ...assinatura(user, "prescritor_nome"),
    }),
  });
  const prescricao = Array.isArray(cab) ? cab[0] : cab;
  if (!prescricao?.id || !itens?.length) return prescricao;

  await sb("pep_prescricao_itens", {
    method: "POST",
    body: JSON.stringify(itens.map((i, k) => ({
      ...i, prescricao_id: prescricao.id, episodio_id: episodio.id,
      prontuario: episodio.prontuario, ordem: k,
      usuario: assinaturaDe(user).profissional_nome,
    }))),
  });
  return prescricao;
}

// ── PRESCRIÇÃO "SEM LIBERAR" ────────────────────────────────
//
// O rascunho é a ÚNICA coisa da prescrição que se muda e se apaga — por
// isso mora em tabela própria, que só o autor alcança (RLS, não a tela).
// Ver supabase/migracao-pep-prescricao-rascunho.sql.

/**
 * Grava o rascunho: cria na primeira vez, atualiza nas seguintes.
 *
 * ⚠️ `base_prescricao_id` SÓ ENTRA NA CRIAÇÃO. É a prescrição vigente de
 * quando o rascunho nasceu, e é com ela que a liberação confere se alguém
 * liberou outra no meio. Regravá-la a cada "salvar" apagaria a pergunta.
 *
 * 🔴 CONFERE A LINHA DE VOLTA: o PostgREST responde 2xx com zero linhas
 * quando o RLS filtra, e "rascunho salvo" que não salvou é trabalho perdido
 * que o médico só descobre amanhã.
 */
export async function salvarRascunhoPrescricao(sb, episodio, { id = null, tipo, itens, observacao, baseId = null }) {
  if (!sb) return { ok: false, erro: "Sem conexão com o banco." };
  const campos = { tipo: tipo || "medica", itens: itens || [], observacao: observacao || null };
  const r = id
    ? await sb(`pep_prescricao_rascunhos?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(campos) })
    : await sb("pep_prescricao_rascunhos", {
        method: "POST",
        body: JSON.stringify({ ...campos, episodio_id: episodio.id, prontuario: episodio.prontuario,
                               base_prescricao_id: baseId }),
      });
  const linha = Array.isArray(r) ? r[0] : null;
  if (!linha?.id) {
    return { ok: false, erro: "O rascunho NÃO foi salvo. O aviso vermelho no topo diz o motivo — costuma ser sessão expirada ou falta de permissão de escrita no prontuário." };
  }
  return { ok: true, rascunho: linha };
}

/** Joga o rascunho fora. Só o próprio — o RLS não alcança o de outra pessoa. */
export async function descartarRascunhoPrescricao(sb, id) {
  if (!sb || !id) return { ok: false, erro: "Nada para descartar." };
  const r = await sb(`pep_prescricao_rascunhos?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE", headers: { Prefer: "return=representation" } });
  if (!Array.isArray(r)) return { ok: false, erro: "O rascunho NÃO foi descartado. O aviso vermelho no topo diz o motivo." };
  return { ok: true };
}

/**
 * Faz o rascunho passar a nascer da prescrição vigente de AGORA — depois que
 * o autor viu a que outro profissional liberou no meio.
 */
export async function rebasearRascunhoPrescricao(sb, id, baseId) {
  const r = await sb(`pep_prescricao_rascunhos?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH", headers: { Prefer: "return=representation" },
    body: JSON.stringify({ base_prescricao_id: baseId ?? null }) });
  return Array.isArray(r) && r.length === 1;
}

/** As prescrições do episódio como estão AGORA no banco (não as da tela). */
export async function lerPrescricoesAgora(sb, episodioId) {
  const r = await sb(`pep_prescricoes?episodio_id=eq.${encodeURIComponent(episodioId)}&select=*&order=criado_em.desc`).catch(() => null);
  return listaLida(r);
}

/**
 * LIBERA o rascunho: vira prescrição assinada, definitiva.
 *
 * Cabeçalho, itens e a remoção do rascunho acontecem NUMA TRANSAÇÃO no
 * banco (`pep_liberar_prescricao`). Três chamadas daqui deixariam, na
 * falha do meio, uma prescrição sem itens substituindo a de ontem — ou um
 * rascunho de uma prescrição já liberada, pronto para ser liberado de novo.
 *
 * A assinatura (nome, conselho, registro) é o retrato do cadastro AGORA,
 * congelado na prescrição (CFM 2.299/2021) — o mesmo que a assinatura
 * direta fazia.
 */
export async function liberarPrescricao(sb, rascunho, user) {
  if (!sb) return { ok: false, erro: "Sem conexão com o banco." };
  const a = assinaturaDe(user);
  const r = await sb("rpc/pep_liberar_prescricao", {
    method: "POST",
    body: JSON.stringify({
      p_rascunho_id: rascunho.id,
      p_prescritor_nome: a.profissional_nome,
      p_conselho: a.conselho || null,
      p_registro_conselho: a.registro_conselho || null,
    }),
  });
  if (!r?.prescricao_id) {
    return {
      ok: false,
      erro: "A liberação NÃO foi confirmada. Ela é feita de uma vez: ou a prescrição foi liberada inteira, ou nada mudou e o rascunho continua. Recarregue a prescrição e veja qual dos dois antes de tentar de novo — o aviso vermelho no topo diz o motivo.",
    };
  }
  const esperados = Array.isArray(rascunho.itens) ? rascunho.itens.length : 0;
  if (r.itens !== esperados) {
    return { ok: false, erro: `A prescrição foi liberada com ${r.itens} de ${esperados} itens. Confira a prescrição antes de seguir.` };
  }
  return { ok: true, prescricaoId: r.prescricao_id };
}

/** Suspende/reativa/encerra um item — por EVENTO, nunca por update. */
export async function eventoDoItem(sb, episodio, item, evento, motivo, user) {
  return sb("pep_prescricao_eventos", {
    method: "POST",
    body: JSON.stringify({
      prescricao_id: item.prescricao_id, item_id: item.id,
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      evento, motivo: motivo || null,
      ...assinatura(user),
    }),
  });
}

// ── APRAZAMENTO ─────────────────────────────────────────────

/**
 * Grava as doses aprazadas.
 *
 * 🔴 CONFERE A LINHA DE VOLTA. O PostgREST responde 2xx com ZERO linhas
 * quando a RLS filtra — e um aprazamento gravado em silêncio é uma grade
 * que a enfermagem acha que combinou e não existe.
 */
export async function aprazarDoses(sb, linhas, user) {
  if (!sb) return { ok: false, erro: "Sem conexão com o banco." };
  if (!linhas?.length) return { ok: false, erro: "Nenhuma dose para aprazar." };
  const corpo = linhas.map(l => ({ ...l, usuario: user?.name || null }));
  const r = await sb("pep_aprazamentos", { method: "POST", body: JSON.stringify(corpo) });
  // ⚠️ "NÃO DEU PARA SABER" E "ENTROU METADE" SÃO COISAS DIFERENTES, e a
  // conduta de quem lê também: no primeiro caso é preciso ABRIR a grade
  // para ver o que há; no segundo o sistema já sabe quantas faltam.
  // Colapsar os dois num "0 de N" diria à enfermagem que nada foi aprazado
  // quando talvez tudo tenha sido — e aí ela apraza de novo, duplicando.
  if (!Array.isArray(r)) {
    return {
      ok: false,
      erro: `O aprazamento foi enviado mas NÃO FOI POSSÍVEL CONFIRMAR se as ${corpo.length} doses entraram. Abra a grade e confira antes de aprazar de novo — repetir agora pode duplicar.`,
    };
  }
  if (r.length !== corpo.length) {
    return {
      ok: false,
      erro: `O aprazamento NÃO foi gravado por inteiro (${r.length} de ${corpo.length} doses). Confira a grade antes de aprazar de novo — repetir agora duplicaria o que entrou.`,
    };
  }
  return { ok: true, doses: r };
}

/**
 * Reaprazar: cancela as doses futuras e insere as novas NUMA TRANSAÇÃO SÓ.
 *
 * ⚠️ CANCELA, não apaga: aprazar é ato de enfermagem com registro no
 * conselho, e apagar a linha apaga quem aprazou aquela dose. O gatilho do
 * banco recusa cancelar dose JÁ ADMINISTRADA — o plano não reescreve o
 * fato — e a função nem a alcança.
 *
 * 🔴 POR QUE NÃO SÃO DUAS CHAMADAS (um PATCH cancelando, um POST inserindo).
 *
 * Era assim, e o demo mostrou o estrago em 16/10/2026: o cancelamento
 * gravou (21 doses), a inserção bateu num `duplicate key`, e o paciente
 * ficou com UMA dose vigente. A grade de medicação esvaziou.
 *
 * Duas chamadas HTTP não têm transação entre si. Qualquer motivo para a
 * segunda falhar — colisão de horário, RLS, rede caindo no meio — deixa o
 * plano cancelado e nada no lugar. E grade vazia, para quem está na
 * enfermaria, é indistinguível de "não há prescrição".
 *
 * A função `apraz_reaprazar` faz as duas coisas no banco: ou a troca
 * inteira vale, ou nada muda e o plano antigo continua de pé.
 */
export async function reaprazarDoses(sb, itemId, motivo, linhas, user) {
  if (!sb) return { ok: false, erro: "Sem conexão com o banco." };
  if (!linhas?.length) return { ok: false, erro: "Nenhuma dose para aprazar." };
  const corpo = linhas.map(l => ({ ...l, usuario: user?.name || null }));
  const r = await sb("rpc/apraz_reaprazar", {
    method: "POST",
    body: JSON.stringify({
      p_item_id: itemId,
      p_motivo: String(motivo ?? "").trim(),
      p_quem: user?.name || null,
      p_doses: corpo,
    }),
  });
  // ⚠️ Aqui "não deu para saber" é MENOS perigoso do que era: a troca é
  // atômica, então o plano antigo ou foi substituído por inteiro ou
  // continua inteiro. O que nunca mais acontece é ficar sem nenhum.
  if (!Array.isArray(r)) {
    return {
      ok: false,
      erro: `Não foi possível confirmar o reaprazamento das ${corpo.length} doses. A troca é feita de uma vez: ou valeu inteira, ou o plano anterior continua valendo. Abra a grade e veja qual dos dois antes de refazer.`,
    };
  }
  if (r.length !== corpo.length) {
    return {
      ok: false,
      erro: `O reaprazamento voltou com ${r.length} de ${corpo.length} doses. Confira a grade antes de refazer.`,
    };
  }
  return { ok: true, doses: r };
}

/** Registra administração (ou a não-administração, com o motivo). */
export async function registrarAdministracao(sb, episodio, adm, user) {
  return sb("pep_administracoes", {
    method: "POST",
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      ...adm,
      administrado_em: adm.administrado_em || new Date().toISOString(),
      ...assinatura(user, "executor_nome"),
    }),
  });
}

/**
 * Registra que alguém ABRIU este prontuário.
 * Silencioso por design: falha aqui não pode impedir o acesso ao
 * prontuário — atrapalhar o cuidado para salvar um log seria pior que o
 * log faltar. Mas a falha aparece no console pelo sbFetch.
 */
export function registrarAcesso(sb, prontuario, origem, contexto, user) {
  try {
    sb("pep_acessos", {
      method: "POST",
      body: JSON.stringify({
        prontuario, origem, contexto: contexto ? String(contexto) : null,
        usuario: user?.name || null, papel: user?.role || null,
      }),
    });
  } catch { /* nunca bloqueia a tela */ }
}

// ── FASE 3: RECONCILIAÇÃO E ALTA ────────────────────────────

/**
 * Acrescenta um medicamento à lista de uso domiciliar do PACIENTE.
 * Append-only: corrigir é gravar outro apontando para este em `corrige_id`.
 */
export async function registrarMedicamentoUso(sb, prontuario, episodio, med, user) {
  return sb("pep_medicamentos_uso", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario, episodio_id: episodio?.id || null,
      medicamento_id: med.medicamento_id || null,
      descricao: med.descricao,
      substancia: med.substancia || null,
      dose: med.dose || null,
      dose_valor: med.dose_valor ?? null,
      dose_unidade: med.dose_unidade || null,
      via: med.via || null,
      frequencia: med.frequencia || null,
      frequencia_dia: med.frequencia_dia ?? null,
      uso_continuo: med.uso_continuo !== false,
      indicacao: med.indicacao || null,
      fonte: med.fonte || "paciente",
      confiabilidade: med.confiabilidade || null,
      situacao: med.situacao || "ativa",
      // registro de entrevista: "perguntei, não usa nada"
      sem_uso: !!med.sem_uso,
      observacao: med.observacao || null,
      corrige_id: med.corrige_id || null,
      motivo_correcao: med.motivo_correcao || null,
      ...assinatura(user),
    }),
  });
}

/**
 * Assina a reconciliação: cabeçalho com o placar + uma linha por decisão.
 *
 * Nasce concluída, como a prescrição. Não existe rascunho no banco: uma
 * reconciliação abandonada no meio que o sistema conta como existente é
 * pior que nenhuma — a tela diria "já foi feita".
 */
export async function salvarReconciliacao(sb, episodio, { momento, linhas = [], observacao, substituiId }, user) {
  const discrepantes = linhas.filter(l => l.discrepancias?.length).length;
  const cab = await sb("pep_reconciliacoes", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      momento: momento || "admissao",
      substitui_id: substituiId || null,
      total_itens: linhas.length,
      total_discrepancias: discrepantes,
      total_pendentes: linhas.filter(l => l.pendente).length,
      observacao: observacao || null,
      concluida_em: new Date().toISOString(),
      ...assinatura(user),
    }),
  });
  const rec = Array.isArray(cab) ? cab[0] : cab;
  if (!rec?.id || !linhas.length) return rec;

  await sb("pep_reconciliacao_itens", {
    method: "POST",
    body: JSON.stringify(linhas.map((l, k) => {
      const base = l.item || {};
      return {
        reconciliacao_id: rec.id,
        prontuario: episodio.prontuario, episodio_id: episodio.id,
        origem: l.origem || "domiciliar",
        medicamento_uso_id: l.origem === "domiciliar" ? (base.id || null) : null,
        prescricao_item_id: l.origem === "hospitalar" ? (base.id || null) : null,
        medicamento_id: base.medicamento_id || null,
        // posologia COPIADA: a prescrição de amanhã substitui a de hoje, e
        // a decisão precisa continuar dizendo sobre o que ela foi tomada.
        descricao: base.descricao || base.nome || "(sem descrição)",
        dose: base.dose ?? null,
        dose_valor: base.dose_valor ?? null,
        dose_unidade: base.dose_unidade || null,
        via: base.via || null,
        frequencia: base.frequencia || null,
        frequencia_dia: base.frequencia_dia ?? null,
        decisao: l.decisao || null,
        justificativa: l.justificativa || null,
        discrepancia: !!l.discrepancias?.length,
        tipo_discrepancia: l.discrepancias?.[0]?.tipo || null,
        leva_para_casa: l.levaParaCasa,
        ordem: k,
        usuario: assinaturaDe(user).profissional_nome,
      };
    })),
  });
  return rec;
}

/**
 * Emite o sumário de alta. Documento — não se edita: retificar é emitir
 * outro com `substitui_id`, e o original continua legível.
 *
 * `texto_impressao` guarda a via impressa como saiu, porque enquanto não
 * houver assinatura qualificada é o papel assinado à mão que vale
 * (COFEN 754/2024, art. 2º, §3º), e reimprimir tem de dar a mesma folha.
 */
export async function emitirSumarioAlta(sb, episodio, sumario, { medicamentos = [], suspensos = [], texto, reconciliacaoId, substituiId } = {}, user) {
  return sb("pep_sumarios_alta", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      admissao_em: sumario.admissao_em || null,
      alta_em: sumario.alta_em || new Date().toISOString(),
      dias_internacao: sumario.dias_internacao ?? null,
      setor: sumario.setor || null, leito: sumario.leito || null,
      desfecho: sumario.desfecho,
      desfecho_detalhe: sumario.desfecho_detalhe || null,
      diagnostico_principal: sumario.diagnostico_principal || null,
      cid_principal: sumario.cid_principal || null,
      cid_secundarios: sumario.cid_secundarios || null,
      motivo_internacao: sumario.motivo_internacao || null,
      resumo_internacao: sumario.resumo_internacao || null,
      procedimentos: sumario.procedimentos || null,
      exames_relevantes: sumario.exames_relevantes || null,
      condicao_alta: sumario.condicao_alta || null,
      orientacoes: sumario.orientacoes || null,
      sinais_de_alerta: sumario.sinais_de_alerta || null,
      retorno_em: sumario.retorno_em || null,
      retorno_servico: sumario.retorno_servico || null,
      reconciliacao_id: reconciliacaoId || null,
      medicamentos_alta: medicamentos,
      medicamentos_suspensos: suspensos,
      texto_impressao: texto || null,
      substitui_id: substituiId || null,
      assinado_em: new Date().toISOString(),
      ...assinatura(user),
    }),
  });
}

/**
 * Fecha o episódio: registra alta, desfecho e status.
 *
 * ESTE É O ÚNICO UPDATE DO MÓDULO, e é deliberado. `pep_episodios` guarda
 * o ESTADO da internação (aberta/encerrada, em qual leito), não a narrativa
 * clínica — o registro imutável do desfecho é o sumário de alta, que já foi
 * gravado antes desta chamada. Abrir e fechar episódio por eventos
 * append-only só acrescentaria uma tabela para derivar o que uma coluna
 * `status` responde direto.
 *
 * A ordem importa: sumário primeiro, episódio depois. Se falhar aqui, o
 * documento existe e o leito continua ocupado — situação visível e
 * corrigível. Na ordem inversa o paciente teria alta sem sumário nenhum.
 */
export async function encerrarEpisodio(sb, episodio, { desfecho, desfecho_detalhe, alta_em }, user) {
  return sb(`pep_episodios?id=eq.${episodio.id}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      alta_em: alta_em || new Date().toISOString(),
      desfecho: desfecho || null,
      desfecho_detalhe: desfecho_detalhe || null,
      status: "encerrado",
      atualizado_em: new Date().toISOString(),
      usuario: assinaturaDe(user).profissional_nome,
    }),
  });
}

/** Data civil LOCAL em YYYY-MM-DD. Não usar toISOString: devolve UTC. */
export function dataLocalISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ── FASE 1b: SAE / PROCESSO DE ENFERMAGEM ───────────────────
// Autoria congelada nas colunas próprias das tabelas enf_sae_* (registrado_por/
// prescritor_nome/executor_nome + categoria + conselho), no mesmo padrão da
// Fase 1a (registrarEscala) — não usa o helper assinatura(), que gravaria a
// coluna `usuario` que estas tabelas de registro não têm.

/** Registra o histórico de enfermagem (coleta de dados). Append-only. */
export async function registrarHistoricoEnfermagem(sb, episodio, { modelo, dados, queixa, exame_fisico, observacao, corrige_id, motivo_correcao } = {}, user) {
  const a = assinaturaDe(user);
  return sb("enf_sae_historico", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      modelo: modelo || "necessidades_humanas",
      dados: dados || {},
      queixa: queixa || null,
      exame_fisico: exame_fisico || null,
      observacao: observacao || null,
      registrado_por: a.profissional_nome, conselho: a.conselho, registro_conselho: a.registro_conselho,
      categoria: user?.categoria || null,
      corrige_id: corrige_id || null, motivo_correcao: motivo_correcao || null,
    }),
  });
}

/**
 * Registra um diagnóstico de enfermagem (NANDA-I). Privativo do enfermeiro
 * (a tela barra por podeClinico "diagnostico_enfermagem"). Append-only:
 * resolver/suspender é novo registro com `corrige_id`.
 */
export async function registrarDiagnostico(sb, episodio, dx, user) {
  const a = assinaturaDe(user);
  return sb("enf_sae_diagnosticos", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      historico_id: dx.historico_id || null,
      catalogo_id: dx.catalogo_id || null,
      codigo: dx.codigo || null,
      titulo: dx.titulo,
      dominio: dx.dominio || null,
      subtipo: dx.subtipo || null,
      caracteristicas: dx.caracteristicas || [],
      fatores: dx.fatores || [],
      resultado_esperado: dx.resultado_esperado || null,
      prioridade: dx.prioridade || null,
      status: dx.status || "ativo",
      registrado_por: a.profissional_nome, conselho: a.conselho, registro_conselho: a.registro_conselho,
      categoria: user?.categoria || null,
      corrige_id: dx.corrige_id || null, motivo_correcao: dx.motivo_correcao || null,
    }),
  });
}

/**
 * Assina a prescrição de enfermagem: cabeçalho + itens (cuidados aprazados).
 * Espelha assinarPrescricao (médica). `substituiId` aposenta a prescrição
 * anterior — o "represcrever" do dia seguinte. Privativo do enfermeiro.
 */
export async function assinarPrescricaoEnf(sb, episodio, { itens = [], observacao, substituiId } = {}, user) {
  const agora = new Date().toISOString();
  const a = assinaturaDe(user);
  const cab = await sb("enf_sae_prescricoes", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      data_referencia: dataLocalISO(),
      substitui_id: substituiId || null,
      observacao: observacao || null,
      inicio_em: agora, assinada_em: agora,
      prescritor_nome: a.profissional_nome, conselho: a.conselho, registro_conselho: a.registro_conselho,
      categoria: user?.categoria || null,
    }),
  });
  const prescricao = Array.isArray(cab) ? cab[0] : cab;
  if (!prescricao?.id || !itens.length) return prescricao;

  await sb("enf_sae_prescricao_itens", {
    method: "POST",
    body: JSON.stringify(itens.map((i, k) => ({
      prescricao_id: prescricao.id, episodio_id: episodio.id, prontuario: episodio.prontuario,
      diagnostico_id: i.diagnostico_id || null,
      catalogo_id: i.catalogo_id || null,
      codigo_nic: i.codigo_nic || null,
      descricao: i.descricao,
      detalhe: i.detalhe || null,
      frequencia: i.frequencia || null,
      frequencia_dia: i.frequencia_dia ?? null,
      intervalo_horas: i.intervalo_horas ?? null,
      se_necessario: !!i.se_necessario,
      horarios: i.horarios || [],
      ordem: k,
      usuario: a.profissional_nome,
    }))),
  });
  return prescricao;
}

/**
 * Registra a checagem do cuidado à beira-leito — o técnico executa e checa,
 * como checa a medicação. "não realizado" carrega o motivo. Append-only.
 */
export async function registrarChecagemCuidado(sb, episodio, { item_id, prescricao_id, competencia, horario_previsto, status, motivo, observacao, executado_em } = {}, user) {
  const a = assinaturaDe(user);
  return sb("enf_sae_checagem", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario, episodio_id: episodio.id,
      item_id, prescricao_id: prescricao_id || null,
      competencia: competencia || dataLocalISO(),
      horario_previsto: horario_previsto || null,
      status: status || "realizado",
      motivo: motivo || null,
      observacao: observacao || null,
      executado_em: executado_em || new Date().toISOString(),
      executor_nome: a.profissional_nome, conselho: a.conselho, registro_conselho: a.registro_conselho,
      categoria: user?.categoria || null,
    }),
  });
}

/**
 * Cria/atualiza um item do catálogo da SAE (diagnóstico ou intervenção).
 * Só ADM Master (a tela restringe). Upsert por `id` — é curadoria editável,
 * não registro clínico; cada item nasce `status='em_validacao'`.
 */
export async function salvarCatalogoSae(sb, item, user) {
  return sb("enf_sae_catalogo?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ ...item, usuario: user?.name || null, updated_at: new Date().toISOString() }),
  });
}

/**
 * Evolução de enfermagem — a 5ª etapa da SAE, reusando `pep_evolucoes` (a mesma
 * tabela das demais evoluções, `tipo` diferente). Aparece na linha do tempo do
 * Paciente 360 com o rótulo próprio. Registro imutável (append-only).
 */
export async function registrarEvolucaoEnfermagem(sb, episodio, texto, user) {
  return sb("pep_evolucoes", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      prontuario: episodio.prontuario,
      tipo: "evolucao_enfermagem",
      texto,
      usuario: assinaturaDe(user).profissional_nome,
    }),
  });
}
