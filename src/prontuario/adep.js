// ═══════════════════════════════════════════════════════════
// ADEP — a grade de 24 h do dia de enfermagem
//
// O nome é o do Tasy (Administração Eletrônica de Prescrição): uma linha
// por item da prescrição vigente, uma coluna por hora, e em cada cruzamento
// a dose prevista e o que aconteceu com ela. A enfermagem vê o turno
// inteiro de uma vez, em vez de abrir item por item.
//
// Puro: a tela (`Adep.jsx`) só desenha. Não há dado novo — é o mesmo
// aprazamento e as mesmas administrações que a aba Prescrição já carrega.
// ═══════════════════════════════════════════════════════════

import { dosesVigentes } from "../clinico/aprazamento.js";
import { horariosDoDia, checarAprazamento } from "../clinico/prontuario.js";
import { naoDeuParaLer } from "../util/leitura.js";

/**
 * O dia de enfermagem começa às 07h — a troca do plantão diurno, e o
 * horário em que a passagem de turno fecha a folha do dia anterior.
 * Antes das 07h ainda é o dia que começou ontem.
 */
export const HORA_DO_PLANTAO = 7;
/** A mesma tolerância da aba Prescrição (`checarAprazamento`). */
export const TOLERANCIA_MIN = 60;
/**
 * Quanto ANTES da hora a grade aceita registrar uma dose como aquela dose —
 * a mesma janela de `doseQueEstaSendoCumprida` (aba Prescrição).
 *
 * 🔴 ACHADO CAMINHANDO NO DEMO (06/12/2026): sem limite, a dose das 05h de
 * AMANHÃ era um botão às 19h de hoje. Um clique errado e a dose da
 * madrugada ficava registrada como dada.
 */
export const ANTECIPACAO_MAX_MIN = 240;
const HORA_MS = 3600000;

export function inicioDoDiaDeEnfermagem(agora = new Date(), hora = HORA_DO_PLANTAO) {
  const a = new Date(agora);
  const i = new Date(a);
  i.setHours(hora, 0, 0, 0);
  if (a < i) i.setDate(i.getDate() - 1);
  return i;
}

/** As 24 colunas: o instante em que cada hora começa. */
export function colunasDaGrade(inicio) {
  const t0 = new Date(inicio).getTime();
  return Array.from({ length: 24 }, (_, k) => new Date(t0 + k * HORA_MS));
}

function colunaDe(instante, inicio) {
  const k = Math.floor((new Date(instante).getTime() - new Date(inicio).getTime()) / HORA_MS);
  return k >= 0 && k < 24 ? k : -1;
}

/**
 * Administrações que valem: tira as que foram CORRIGIDAS por outra.
 * O registro é append-only — a checagem errada continua no banco, e quem
 * a corrige aponta para ela em `corrige_id`.
 */
function administracoesValidas(adms) {
  const lista = (Array.isArray(adms) ? adms : []).filter(Boolean);
  const corrigidas = new Set(lista.filter(a => a.corrige_id != null).map(a => String(a.corrige_id)));
  return lista.filter(a => !corrigidas.has(String(a.id)));
}

const instanteDa = a => new Date(a.administrado_em || a.criado_em);
const foiDada = a => (a.status || "administrado") === "administrado";

/**
 * Os horários previstos do item dentro da janela, e de onde vieram.
 *
 * 🔴 O APRAZADO MANDA SOBRE O DERIVADO — a mesma regra da aba Prescrição.
 * Item que foi aprazado e não tem dose nesta janela fica SEM horário: a
 * enfermagem combinou o plano, e o sistema não completa com palpite.
 */
function previstosDoItem(item, aprazamentos, inicio, fim, inicioPrescricao) {
  if (item.se_necessario) return { origem: "sos", slots: [] };
  // Soro e O₂ contínuos correm sem horário de dose: a linha diz CONTÍNUO, e
  // não deriva horário de uma frequência que não existe.
  if (item.continuo) return { origem: "continuo", slots: [] };
  const vig = dosesVigentes(aprazamentos, item.id);
  if (vig && vig.length) {
    return {
      origem: "aprazado",
      slots: vig
        .filter(d => { const t = new Date(d.previsto_para); return t >= inicio && t < fim; })
        .map(d => ({ horario: new Date(d.previsto_para), dose: d })),
    };
  }
  // Derivado da frequência: a janela de 07h a 07h atravessa dois dias do
  // calendário, e cada um tem a sua âncora das 06h.
  const amanha = new Date(inicio.getTime() + 24 * HORA_MS);
  const vistos = new Set();
  const slots = [...horariosDoDia(item, inicio, 6, inicioPrescricao), ...horariosDoDia(item, amanha, 6, inicioPrescricao)]
    .filter(h => h >= inicio && h < fim)
    .filter(h => !vistos.has(h.getTime()) && vistos.add(h.getTime()))
    .map(h => ({ horario: h, dose: null }));
  // `vig === null`: a leitura do aprazamento não desceu. Os horários abaixo
  // são derivados, e a tela tem de dizer que pode haver plano que ela não viu.
  return { origem: vig === null ? "indisponivel" : "sugerido", slots };
}

/**
 * A grade inteira.
 *
 * Cada dose sai com um `estado`:
 *   administrada · administrada_com_atraso · administrada_adiantada ·
 *   nao_administrada (recusado,
 *   adiado… com o motivo) · atrasada · pendente · desconhecido
 *
 * 🔴 ADMINISTRAÇÕES QUE NÃO FORAM LIDAS NÃO SÃO "NENHUMA ADMINISTRAÇÃO".
 * Com a lista vazia por falha, toda dose passada viraria "atrasada" e toda
 * futura "pendente" — e quem vê "pendente" administra. É dose em dobro.
 * Nesse caso o estado é `desconhecido` e `admsIlegiveis` avisa a tela.
 *
 * 🔴 A DOSE QUE TEM ELO NÃO É ADIVINHADA. A administração registrada com
 * `aprazamento_id` diz qual dose cumpriu; só as que não dizem passam pelo
 * casamento por horário de `checarAprazamento`.
 *
 * O que foi administrado e não cumpriu horário nenhum (SOS, dose extra)
 * sai em `extras`, na coluna da hora em que aconteceu: some da grade, e a
 * dose extra é a que ninguém conta na próxima.
 */
export function gradeAdep({ itens, aprazamentos, administracoes, inicioPrescricao = null,
                            inicio, agora = new Date(), tolerancia = TOLERANCIA_MIN } = {}) {
  const ini = new Date(inicio ?? inicioDoDiaDeEnfermagem(agora));
  const fim = new Date(ini.getTime() + 24 * HORA_MS);
  const tAgora = new Date(agora).getTime();
  const admsIlegiveis = naoDeuParaLer(administracoes);
  const tolMs = tolerancia * 60000;
  const validas = administracoesValidas(administracoes);

  const linhas = (Array.isArray(itens) ? itens : []).filter(Boolean).map(item => {
    const { origem, slots } = previstosDoItem(item, aprazamentos, ini, fim, inicioPrescricao);
    const doItem = validas.filter(a => String(a.item_id) === String(item.id));

    if (admsIlegiveis) {
      return { item, origem, extras: [],
               doses: slots.map(s => ({ ...s, coluna: colunaDe(s.horario, ini), estado: "desconhecido" })) };
    }

    // 1) Doses com elo explícito.
    const porDose = new Map();
    for (const a of doItem) {
      if (a.aprazamento_id == null) continue;
      const k = String(a.aprazamento_id);
      const atual = porDose.get(k);
      if (!atual || instanteDa(a) > instanteDa(atual)) porDose.set(k, a);
    }
    const resolvidas = new Map();   // índice do slot -> dose resolvida
    slots.forEach((s, i) => {
      const a = s.dose ? porDose.get(String(s.dose.id)) : null;
      if (!a) return;
      const em = instanteDa(a);
      resolvidas.set(i, foiDada(a)
        // ⚠️ ADIANTADA TAMBÉM É FORA DO HORÁRIO. Achado no demo: a dose das
        // 21h dada às 19h aparecia "no horário". O casamento por horário
        // nunca vê isso (só aceita 1 h antes); com o elo, a dose pode ter
        // sido registrada bem antes, e a grade tem de dizer.
        ? { estado: em.getTime() > s.horario.getTime() + tolMs ? "administrada_com_atraso"
                  : em.getTime() < s.horario.getTime() - tolMs ? "administrada_adiantada" : "administrada",
            administradoEm: em, administracao: a }
        : { estado: "nao_administrada", status: a.status, motivo: a.motivo || null, administradoEm: em, administracao: a });
    });

    // 2) Sem elo: casamento por horário, só entre o que sobrou. A
    // administração que cita uma dose de FORA da janela pertence àquela
    // dose — não entra aqui.
    const soltas = doItem.filter(a => a.aprazamento_id == null)
      .filter(a => { const t = instanteDa(a).getTime(); return t >= ini.getTime() - tolMs && t < fim.getTime(); });
    const livres = slots.map((s, i) => i).filter(i => !resolvidas.has(i));
    const casadas = checarAprazamento(livres.map(i => slots[i].horario), soltas.filter(foiDada), new Date(tAgora), tolerancia);
    const usadas = [];
    casadas.forEach((c, k) => {
      const i = livres[k];
      if (c.administrado) {
        usadas.push(c.administradoEm.getTime());
        resolvidas.set(i, { estado: c.administradoComAtraso ? "administrada_com_atraso" : "administrada", administradoEm: c.administradoEm });
      } else {
        resolvidas.set(i, { estado: c.atrasado ? "atrasada" : "pendente" });
      }
    });

    // 3) O que sobrou das soltas é extra (ou SOS), na hora em que aconteceu.
    const extras = [];
    for (const a of soltas) {
      const t = instanteDa(a).getTime();
      const j = foiDada(a) ? usadas.indexOf(t) : -1;
      if (j >= 0) { usadas.splice(j, 1); continue; }
      const coluna = colunaDe(t, ini);
      if (coluna < 0) continue;
      extras.push({ coluna, administradoEm: new Date(t), estado: foiDada(a) ? "administrada" : "nao_administrada",
                    status: a.status || "administrado", motivo: a.motivo || null, administracao: a });
    }

    return {
      item, origem, extras,
      doses: slots.map((s, i) => ({ ...s, coluna: colunaDe(s.horario, ini), ...resolvidas.get(i) })),
    };
  });

  const colunaAgora = tAgora >= ini.getTime() && tAgora < fim.getTime() ? colunaDe(tAgora, ini) : -1;
  const resumo = { atrasadas: 0, pendentes: 0, administradas: 0 };
  for (const l of linhas) for (const d of l.doses) {
    if (d.estado === "atrasada") resumo.atrasadas++;
    else if (d.estado === "pendente") resumo.pendentes++;
    else if (String(d.estado).startsWith("administrada")) resumo.administradas++;
  }
  return { inicio: ini, fim, agora: new Date(tAgora), colunas: colunasDaGrade(ini), colunaAgora, admsIlegiveis, linhas, resumo };
}

/**
 * Pode registrar a administração desta dose a partir da grade?
 *
 * 🔴 NÃO quando as administrações não foram lidas: "pendente" ali é
 * ignorância, e registrar em cima dela é o caminho da dose em dobro.
 */
export function podeAdministrarDaGrade(grade, dose) {
  if (!grade || grade.admsIlegiveis || !dose) return false;
  if (dose.estado === "atrasada") return true;
  if (dose.estado !== "pendente") return false;
  const falta = new Date(dose.horario).getTime() - new Date(grade.agora ?? Date.now()).getTime();
  return falta <= ANTECIPACAO_MAX_MIN * 60000;
}

/** O que vai para `pep_administracoes` quando a enfermagem checa uma dose na grade. */
export function administracaoDaDose(item, dose) {
  return {
    item_id: item.id, prescricao_id: item.prescricao_id,
    medicamento_id: item.medicamento_id || null,
    descricao: item.descricao, dose: item.dose, via: item.via, status: "administrado",
    // Só a dose APRAZADA tem id. O horário sugerido é palpite do sistema:
    // gravá-lo como `previsto_para` faria o palpite parecer plano combinado.
    aprazamento_id: dose.dose?.id ?? null,
    previsto_para: dose.dose ? dose.horario.toISOString() : null,
  };
}
