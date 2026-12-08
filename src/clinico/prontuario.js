// ═══════════════════════════════════════════════════════════
// PRONTUÁRIO DO PACIENTE INTERNADO — regras de leitura
//
// PROBLEMA QUE RESOLVE
// Todo o aparato clínico do sistema (prescrição, evolução, checagem de
// medicação) vivia dentro do modal do Pronto-Socorro. O paciente
// INTERNADO — que é quem passa dias recebendo medicação — não tinha nada.
//
// Estas funções derivam o estado clínico a partir de tabelas append-only.
// Nenhuma delas escreve; nenhuma depende de React, DOM ou rede. Por isso
// são testáveis, e é onde mora a lógica que não pode errar.
//
// O PRINCÍPIO DO APPEND-ONLY
// Nada é alterado no lugar. Um item suspenso não vira "suspenso" na linha
// original: nasce um EVENTO apontando para ele. O estado atual é sempre
// derivado — a última palavra sobre cada item. Isso é exigência legal
// (CFM 1.638/2002 art. 5º), e tem um efeito colateral bom: o histórico
// completo fica disponível de graça.
// ═══════════════════════════════════════════════════════════

// ── EPISÓDIO ────────────────────────────────────────────────

/** O episódio aberto do paciente (sem alta). Só pode haver um. */
export function episodioAtivo(episodios) {
  const lista = Array.isArray(episodios) ? episodios : [];
  return lista.find(e => (e.status || "aberto") === "aberto" && !e.alta_em) || null;
}

/** Dias de internação até agora (ou até a alta). */
export function diasInternacao(episodio, agora = new Date()) {
  if (!episodio?.admissao_em) return null;
  const ini = new Date(episodio.admissao_em);
  const fim = episodio.alta_em ? new Date(episodio.alta_em) : agora;
  return Math.max(0, Math.floor((fim - ini) / 86400000));
}

// ── PRESCRIÇÃO ──────────────────────────────────────────────

// Um item pode receber vários eventos ao longo da internação
// (suspender → reativar → suspender). Vale o último.
const PESO_EVENTO = { suspenso: "suspenso", reativado: "ativo", encerrado: "encerrado" };

/**
 * Estado atual de cada item, derivado dos eventos.
 * Devolve um mapa { item_id: "ativo" | "suspenso" | "encerrado" }.
 */
export function estadoDosItens(eventos) {
  const porItem = {};
  for (const ev of (Array.isArray(eventos) ? eventos : [])) {
    if (!ev.item_id) continue;
    const anterior = porItem[ev.item_id];
    // "último" pela data; empate desempata pelo id (append-only cresce)
    if (!anterior || new Date(ev.criado_em) > new Date(anterior.criado_em)
        || (new Date(ev.criado_em).getTime() === new Date(anterior.criado_em).getTime() && ev.id > anterior.id)) {
      porItem[ev.item_id] = ev;
    }
  }
  const estado = {};
  for (const [id, ev] of Object.entries(porItem)) {
    estado[id] = PESO_EVENTO[ev.evento] || "ativo";
  }
  return estado;
}

/**
 * A prescrição que vale hoje. Uma prescrição substituída por outra
 * (`substitui_id`) sai de cena — é o "represcrever" do dia seguinte.
 */
export function prescricaoVigente(prescricoes, dataRef = null) {
  const lista = (Array.isArray(prescricoes) ? prescricoes : []).filter(p => p.assinada_em);
  if (!lista.length) return null;
  const substituidas = new Set(lista.map(p => p.substitui_id).filter(Boolean));
  const vivas = lista.filter(p => !substituidas.has(p.id));
  const doDia = dataRef ? vivas.filter(p => p.data_referencia === dataRef) : vivas;
  const alvo = doDia.length ? doDia : vivas;
  // mais recente primeiro
  return [...alvo].sort((a, b) => new Date(b.assinada_em) - new Date(a.assinada_em))[0] || null;
}

/** Itens ativos de uma prescrição, já com o estado derivado dos eventos. */
export function itensAtivos(itens, eventos) {
  const estado = estadoDosItens(eventos);
  return (Array.isArray(itens) ? itens : [])
    .map(i => ({ ...i, estado: estado[i.id] || "ativo" }))
    .filter(i => i.estado === "ativo")
    .sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999));
}

// ── APRAZAMENTO ─────────────────────────────────────────────

/**
 * Gera os horários do dia para um item, a partir da frequência.
 *
 * Regra adotada: distribui as doses uniformemente em 24h a partir de um
 * horário âncora. NÃO usa `new Date()` internamente — recebe a data — para
 * ser testável e para não repetir o bug de fuso que o projeto já teve
 * (o banco roda em UTC; após as 21h no Brasil `current_date` já é amanhã).
 *
 * "Se necessário" (SOS) não gera horário: por definição não tem hora marcada.
 *
 * 🔴 `inicio` É O INSTANTE EM QUE A PRESCRIÇÃO PASSOU A VALER, e ele não é
 * opcional por preciosismo — é o conserto de um alarme falso medido
 * (15/10/2026):
 *
 *   paciente internado às 22h, medicação 8/8h, nada administrado ainda.
 *   A âncora fixa de 06h gerava 06h, 14h, 22h — e a tela acusava DUAS
 *   DOSES ATRASADAS, de horários que passaram ANTES de a prescrição
 *   existir. Todo paciente admitido depois das 07h começava o primeiro dia
 *   com dose atrasada fantasma.
 *
 * Uma dose que nunca existiu não está atrasada. Alarme falso em sinal de
 * segurança é pior que alarme nenhum: ensina a ignorar os verdadeiros.
 *
 * ⚠️ O dado já existia: `pep_prescricoes.inicio_em` é gravado em TODA
 * prescrição assinada desde sempre — e nunca tinha sido lido.
 */
export function horariosDoDia(item, dataBase, horaAncora = 6, inicio = null) {
  if (!item || item.se_necessario) return [];
  const freq = Number(item.frequencia_dia) || 0;
  const intervalo = Number(item.intervalo_horas) || (freq ? 24 / freq : 0);
  if (!intervalo || intervalo <= 0) return [];

  const base = new Date(dataBase);
  base.setHours(horaAncora, 0, 0, 0);
  const horarios = [];
  // O "dia" da prescrição são as 24h a partir da âncora, NÃO o dia civil.
  // Em 6/6h ancorado às 06h, a quarta dose cai à meia-noite e pertence a
  // esta prescrição — cortar por data do calendário a faria sumir, e a
  // dose que some é a que ninguém administra.
  for (let h = 0; h < 24; h += intervalo) {
    horarios.push(new Date(base.getTime() + h * 3600000));
  }

  // ⚠️ `inicio` inválido é tratado como ausente, e NÃO como "zero".
  // `new Date(undefined)` é Invalid Date, e comparar com ele devolve
  // sempre `false` — o que silenciosamente deixaria todos os horários
  // passarem. A ausência de filtro tem de ser uma decisão, não um acidente.
  if (inicio == null) return horarios;
  const t0 = new Date(inicio).getTime();
  if (Number.isNaN(t0)) return horarios;
  return horarios.filter(h => h.getTime() >= t0);
}

/**
 * Cruza o planejado com o realizado.
 * Devolve, para cada horário: se já foi administrado, e se está atrasado.
 */
export function checarAprazamento(horarios, administracoes, agora = new Date(), toleranciaMin = 60) {
  const feitas = (Array.isArray(administracoes) ? administracoes : [])
    .filter(a => (a.status || "administrado") === "administrado")
    .map(a => new Date(a.administrado_em || a.criado_em).getTime())
    .sort((a, b) => a - b);
  const usadas = new Set();
  const slots = [...(horarios || [])].sort((a, b) => a - b);

  // Casa cada administração com o horário previsto que ela cumpre.
  //
  // A regra NÃO é "a mais próxima dentro da tolerância". Uma dose das 06h
  // administrada às 09h continua sendo a dose das 06h — dada com atraso,
  // mas dada. Tratá-la como não-casada faria a tela dizer que a dose foi
  // PULADA, que é uma afirmação clínica diferente e mais grave.
  //
  // Então: cada administração cumpre o último horário previsto igual ou
  // anterior a ela que ainda não foi cumprido. O atraso vira um atributo
  // do cumprimento, não a sua negação.
  const cumprido = new Map();   // índice do slot -> instante em que foi dado
  for (const f of feitas) {
    let alvo = -1;
    for (let k = 0; k < slots.length; k++) {
      if (usadas.has(k)) continue;
      if (slots[k].getTime() <= f + toleranciaMin * 60000) alvo = k;   // o último que já venceu
      else break;
    }
    if (alvo >= 0) { usadas.add(alvo); cumprido.set(alvo, f); }
  }

  return slots.map((h, k) => {
    const alvo = h.getTime();
    const quando = cumprido.get(k);
    const administrado = quando != null;
    return {
      horario: h,
      administrado,
      // O instante da administração que cumpriu este horário — a ADEP usa
      // para saber quais administrações NÃO cumpriram horário nenhum
      // (dose extra), em vez de repetir aqui a regra de casamento.
      administradoEm: administrado ? new Date(quando) : null,
      // administrado, porém fora da janela: o registro tem que preservar
      // essa informação — é dado de qualidade assistencial.
      administradoComAtraso: administrado && quando > alvo + toleranciaMin * 60000,
      atrasado: !administrado && agora.getTime() > alvo + toleranciaMin * 60000,
      pendente: !administrado && agora.getTime() <= alvo + toleranciaMin * 60000,
    };
  });
}

// ── SINAIS VITAIS ───────────────────────────────────────────

/**
 * Série temporal já resolvida (correções aplicadas), do mais antigo ao
 * mais novo — é a ordem que gráfico espera.
 */
export function serieSinaisVitais(registros) {
  const lista = Array.isArray(registros) ? registros : [];
  const corrigidos = new Set(lista.map(r => r.corrige_id).filter(Boolean));
  return lista
    .filter(r => !corrigidos.has(r.id))
    .sort((a, b) => new Date(a.aferido_em || a.criado_em) - new Date(b.aferido_em || b.criado_em));
}

/**
 * As faixas do NEWS por parâmetro: `[mínimo, máximo, pontos]`, inclusivas.
 * Valor fora de todas = 3 pontos (extremo de verdade).
 *
 * Exportadas para o gráfico de tendência pintar o FUNDO com as mesmas
 * faixas que pontuam — duas cópias divergiriam, e o gráfico mostraria
 * verde onde o escore já soma ponto.
 *
 * ⚠️ A faixa de febre ALTA faltava e caía no fallback: 39,5 °C valia 3
 * pontos, e o NEWS diz 2. Sobrepontuar não mata ninguém, mas alarme que
 * exagera é alarme que se aprende a descontar — e aí o que importa some
 * junto. O ≤ 35,0 continua caindo no fallback 3, que é o certo.
 */
export const FAIXAS_NEWS = Object.freeze({
  fr:      [[12, 20, 0], [21, 24, 2], [9, 11, 1]],
  spo2:    [[96, 100, 0], [94, 95, 1], [92, 93, 2]],
  temp:    [[36.1, 38.0, 0], [38.1, 39.0, 1], [39.1, 99, 2], [35.1, 36.0, 1]],
  pa_sist: [[111, 219, 0], [101, 110, 1], [91, 100, 2]],
  fc:      [[51, 90, 0], [91, 110, 1], [111, 130, 2], [41, 50, 1]],
});

/**
 * Pontos do NEWS de UM parâmetro. `null` quando o parâmetro não foi aferido.
 *
 * 🔴 A AUSÊNCIA ERA LIDA COMO ZERO, E ZERO PONTUA 3 (07/12/2026).
 *
 * A guarda antiga testava o valor DEPOIS do `Number()`: barrava o NaN de
 * `Number(undefined)`, mas `Number(null)` e `Number("")` são 0 — e 0 de FR,
 * de SpO₂ ou de temperatura cai fora de todas as faixas: 3 pontos. A linha
 * que volta do banco (`select=*`) traz TODAS as colunas, com `null` nas que
 * ninguém aferiu; uma aferição de PA + FC + SpO₂ normais virava NEWS 6
 * ("avaliação médica urgente") e passava da trava dos três parâmetros com
 * cinco. Os testes não viam porque montavam o objeto sem as chaves — e
 * chave ausente é `undefined`, que a guarda pegava.
 *
 * Achado ao desenhar o gráfico de tendência, que plota o NEWS de cada
 * aferição: buraco não pode virar zero, e zero aqui virava alarme.
 */
export function pontosNews(chave, valor) {
  const faixas = FAIXAS_NEWS[chave];
  if (!faixas) return null;
  if (valor == null || String(valor).trim() === "") return null;
  const v = Number(valor);
  if (!Number.isFinite(v)) return null;
  for (const [min, max, pts] of faixas) if (v >= min && v <= max) return pts;
  return 3;
}

/** Os cortes de nível do escore total, do mais grave para o menos. */
export const NIVEIS_NEWS = Object.freeze([[7, "alto"], [5, "medio"], [1, "baixo"], [0, "normal"]]);

export function nivelDoNews(total) {
  for (const [min, nivel] of NIVEIS_NEWS) if (total >= min) return nivel;
  return "normal";
}

/**
 * O paciente estava em O₂ suplementar nesta aferição? A MESMA leitura que
 * soma os +2 do NEWS — o gráfico marca o oxigênio por aqui, para a marca e
 * o escore nunca discordarem.
 */
export function emOxigenio(sv) {
  return !!(sv && (sv.o2_suplementar ?? sv.suporte_o2 ?? false));
}

/**
 * NEWS (National Early Warning Score) — detecção de deterioração clínica.
 * Padrão do NHS, adotado amplamente no Brasil.
 *
 * APOIO À DECISÃO: não substitui avaliação. Devolve null quando faltam
 * dados demais — pontuar com metade dos parâmetros dá falsa segurança.
 *
 * 🔴 O OXIGÊNIO NÃO PONTUAVA, E A COLUNA EXISTIA PARA ISSO (13/10/2026).
 *
 * `migracao-pep-sinais-spo2.sql` criou `o2_suplementar` dizendo, no próprio
 * cabeçalho, por quê: "o NEWS pontua o paciente em oxigênio mesmo com
 * saturação normal — respirar 95% em ar ambiente e respirar 95% sob cateter
 * são situações clínicas diferentes."
 *
 * A caixa foi para a tela, a enfermagem marcava, o banco gravava — e esta
 * função nunca leu o campo. O paciente em O₂ saía DOIS PONTOS ABAIXO do que
 * o NEWS manda, e sub-triagem é a direção que mata. Pior que não ter o
 * campo: com a caixa na tela, quem marca tem toda razão de achar que o
 * sistema sabe.
 *
 * O mesmo escore é o gatilho do protocolo de sepse (`avaliarGatilhoSepse`,
 * NEWS ≥ 5), então o erro atravessava para lá.
 *
 * ⚠️ DUAS COLUNAS PARA A MESMA COISA: `pep_sinais_vitais` tem
 * `o2_suplementar` (de `pep-sinais-spo2`, que a tela grava) e `suporte_o2`
 * (de `pep-fase1`, que ninguém nunca escreveu). Aqui as duas são lidas, com
 * a nova na frente — linha antiga que só tenha a velha não pode perder os
 * dois pontos por causa de um nome.
 */
export function scoreAlertaPrecoce(sv) {
  if (!sv) return null;
  const pontos = [];
  for (const chave of Object.keys(FAIXAS_NEWS)) {
    const v = pontosNews(chave, sv[chave]);
    if (v != null) pontos.push(v);
  }
  if (sv.consciencia && sv.consciencia !== "A") pontos.push(3);

  // 🔴 A SUFICIÊNCIA É CONTADA ANTES DO OXIGÊNIO, e isso é deliberado.
  //
  // "Ar ambiente" vale 0 no NEWS, mas é um zero que o sistema ASSUME: o
  // campo é booleano com default false, então toda linha "tem" oxigênio
  // respondido. Se ele contasse como parâmetro aferido, uma aferição com
  // só dois sinais vitais passaria da trava dos três — e a trava existe
  // justamente para o escore não sair de meia medição.
  const aferidos = pontos.length;
  if (aferidos < 3) return null;

  // Qualquer O₂ suplementar: +2. As duas colunas, a nova na frente.
  const oxigenio = emOxigenio(sv);
  if (oxigenio) pontos.push(2);

  const total = pontos.reduce((a, b) => a + b, 0);
  return {
    score: total,
    nivel: nivelDoNews(total),
    parametros: aferidos,
    oxigenio,
    conduta: total >= 7 ? "Avaliação médica imediata e considerar cuidados intensivos."
           : total >= 5 ? "Avaliação médica urgente. Aumentar frequência das aferições."
           : total >= 1 ? "Manter monitorização; reavaliar conforme protocolo."
           : "Manter rotina de aferição.",
  };
}

/** A escala usada, carimbada junto do escore para o registro saber de onde veio. */
export const ESCALA_ALERTA = "NEWS";

// ── TIMELINE ────────────────────────────────────────────────

/**
 * Une os registros do episódio numa linha do tempo única.
 * Mesmo formato já usado pelo Paciente 360, para reaproveitar o renderer.
 */
export function timelineEpisodio({ evolucoes = [], prescricoes = [], administracoes = [], sinais = [], anotacoes = [] }) {
  const ev = [];
  const add = (quando, modulo, cor, titulo, detalhe) => {
    if (quando) ev.push({ quando: new Date(quando), modulo, cor, titulo, detalhe });
  };

  for (const e of evolucoes)      add(e.criado_em, "Evolução", "#2dd4bf", e.tipo || "Evolução", (e.texto || "").slice(0, 220));
  for (const p of prescricoes)    add(p.assinada_em || p.criado_em, "Prescrição", "#3b82f6", `Prescrição ${p.tipo || "médica"} assinada`, p.prescritor_nome || p.usuario || "");
  for (const a of administracoes) add(a.administrado_em || a.criado_em, "Medicação", "#a78bfa",
                                      (a.status === "nao_administrado" ? "Não administrado: " : "Administrado: ") + (a.medicamento_nome || a.descricao || ""),
                                      a.motivo || "");
  for (const s of serieSinaisVitais(sinais)) {
    const partes = [s.pa_sist && `PA ${s.pa_sist}/${s.pa_diast || "?"}`, s.fc && `FC ${s.fc}`,
                    s.temp && `T ${s.temp}°`, s.spo2 && `SpO₂ ${s.spo2}%`].filter(Boolean);
    add(s.aferido_em || s.criado_em, "Sinais vitais", "#f59e0b", "Aferição", partes.join(" · "));
  }
  for (const a of anotacoes)      add(a.criado_em, "Enfermagem", "#34d399", a.tipo || "Anotação", (a.texto || "").slice(0, 220));

  return ev.sort((a, b) => b.quando - a.quando);
}
