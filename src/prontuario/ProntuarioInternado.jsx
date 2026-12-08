// ═══════════════════════════════════════════════════════════
// PRONTUÁRIO DO PACIENTE INTERNADO
//
// Preenche a lacuna central do sistema: todo o aparato clínico —
// prescrição, evolução, checagem de medicação — vivia dentro do modal do
// Pronto-Socorro. O paciente internado, que passa DIAS recebendo
// medicação, não tinha nada disso.
//
// Fica em arquivo próprio de propósito: o App.jsx tem 14 mil linhas, e
// duas pessoas editando o mesmo arquivo colidem. Aqui o módulo evolui sem
// disputar espaço com as telas.
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import {
   diasInternacao, prescricaoVigente, itensAtivos,
  horariosDoDia, checarAprazamento, serieSinaisVitais, scoreAlertaPrecoce, ESCALA_ALERTA,
  timelineEpisodio,
} from "../clinico/prontuario.js";
import { diaLocal, fmtDataBR } from "../util/datas.js";
import { situacaoAlergica } from "../clinico/alergias.js";
import { contextoDoInternado } from "./contexto-internado.js";
import { analisarPrescricaoClinica, FARM_GRAV } from "../clinico/alertas.js";
import { rotuloDaValidacao, situacaoDaValidacao } from "../farmacia/internacao.js";
import { podeClinico, motivoDaRecusa, assinaturaDe } from "../clinico/papeis.js";
import {
  carregarProntuario, registrarSinais, registrarAnotacao,
  eventoDoItem, registrarAdministracao, registrarAcesso,
  aprazarDoses, reaprazarDoses,
} from "./dados.js";
import {
  MIN_MOTIVO, horariosSugeridos, hhmm, conferirAprazamento,
  divergenciasDeFrequencia, linhasDoAprazamento, dosesVigentes, dosesSubstituiveis,
  horariosDoItemNoDia, doseQueEstaSendoCumprida,
} from "../clinico/aprazamento.js";
import { resumoReconciliacao, analisarReconciliacao, vigentesDeUso, situacaoUsoDomiciliar, chaveMedicamento } from "../clinico/reconciliacao.js";
import NovaPrescricao from "./NovaPrescricao.jsx";
import Anamnese from "./Anamnese.jsx";
import Reconciliacao from "./Reconciliacao.jsx";
import AltaHospitalar from "./AltaHospitalar.jsx";
import Escalas from "./Escalas.jsx";
import SAE from "./SAE.jsx";
import Adep from "./Adep.jsx";
import { idadeEmAnos } from "./contexto-internado.js";
import { comoExibir } from "../pacientes/identidade.js";
import { BarraDoPaciente, NavLateral } from "./LayoutLateral.jsx";
import { linhaDoLocal } from "./layout-lateral.js";
import { AbaExames } from "../sadt/AbaExames.jsx";
import { naoDeuParaLer, avisoDeFalha } from "../util/leitura.js";
import { agruparItens, resumoDoItem, DISPOSITIVOS_O2 } from "./prescricao-grupos.js";

// Sob demanda: é o único pedaço do prontuário que usa o recharts, e só
// quem abre "Sinais vitais" precisa dele.
const GraficoSinais = lazy(() => import("./GraficoSinais.jsx"));

const cor = { borda: "var(--border)", sup: "var(--surface)", sup2: "var(--surface-2)", txt3: "var(--text-3)", mut: "var(--text-muted)" };
const cartao = { background: cor.sup, border: `1px solid ${cor.borda}`, borderRadius: 10, padding: "14px 16px", marginBottom: 14 };
const rotulo = { fontSize: 11, fontWeight: 700, color: cor.mut, textTransform: "uppercase", letterSpacing: ".07em", marginBottom: 10 };
const inp = { background: "var(--input-bg)", border: `1px solid ${cor.borda}`, borderRadius: 6, padding: "8px 10px", color: "var(--text)", fontSize: 13, outline: "none", width: "100%", boxSizing: "border-box" };
const btn = (c) => ({ background: "transparent", color: c, border: `1px solid ${c}66`, borderRadius: 6, padding: "7px 14px", fontWeight: 700, fontSize: 12.5, cursor: "pointer" });

const hora = d => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dataHora = d => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/*
 * `onContexto`: quando o prontuário está DENTRO de uma tela que já tem a
 * barra do paciente (o Paciente 360), ele não desenha outra — entrega o que
 * só ele sabe (NEWS, reconciliação pendente, leito/dias/CID) por esta
 * função, e a barra de cima mostra. Sem ela, desenha a própria barra.
 */
export default function ProntuarioInternado({ sb, prontuario, currentUser, canEdit, medById = {}, interacoes = [], incompatY = [], hospital = null, onContexto = null }) {
  const [d, setD] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [aba, setAba] = useState("visao");
  const [erro, setErro] = useState("");
  const [prescrevendo, setPrescrevendo] = useState(false);
  // Quantos exames o episódio tem: quem sabe é a AbaExames, que lê os
  // pedidos. `null` até ela contar — "não sei" não é zero. Hook AQUI em cima,
  // antes dos returns de carregando/erro: foi um hook depois de return que
  // derrubou o PS em 03/12/2026.
  const [nExames, setNExames] = useState(null);
  const [examesOcupado, setExamesOcupado] = useState(false);

  const recarregar = useCallback(async () => {
    setCarregando(true);
    try { setD(await carregarProntuario(sb, prontuario)); }
    catch (e) { setErro(e?.message || "Falha ao carregar o prontuário."); }
    setCarregando(false);
  }, [sb, prontuario]);

  useEffect(() => {
    recarregar();
    // LGPD: quem abriu o prontuário de quem. Silencioso — nunca bloqueia.
    registrarAcesso(sb, prontuario, "prontuario_internado", null, currentUser);
  }, [recarregar, sb, prontuario, currentUser]);

  if (carregando) return <div style={{ padding: 24, color: cor.mut, fontSize: 13 }}>Carregando prontuário…</div>;
  if (erro) return <div style={{ ...cartao, borderLeft: "4px solid #f43f5e" }}><strong style={{ color: "#f43f5e" }}>{erro}</strong></div>;

  const ep = d?.episodio;
  if (!ep) {
    return (
      <div style={{ ...cartao, borderLeft: "4px solid #d97706" }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, color: "#d97706", marginBottom: 4 }}>Sem internação aberta</div>
        <div style={{ fontSize: 12.5, color: cor.txt3 }}>
          O prontuário de internação começa quando o episódio é aberto — o que acontece ao internar o paciente
          em um leito. Registros do Pronto-Socorro continuam na aba do atendimento.
        </div>
      </div>
    );
  }

  const dias = diasInternacao(ep);
  const alergia = situacaoAlergica(d.alergias);
  const presc = prescricaoVigente(d.prescricoes);
  const itens = presc ? itensAtivos(d.itens.filter(i => i.prescricao_id === presc.id), d.eventos) : [];
  // O rascunho DESTE usuário (o RLS só devolve o de quem está logado).
  // Leitura que falhou não vira "você não tem rascunho": a aba avisa.
  const meuRascunho = naoDeuParaLer(d.rascunhos) ? null : (d.rascunhos[0] || null);
  const rascunhoIlegivel = naoDeuParaLer(d.rascunhos);
  // ⚠️ Perguntar ANTES de `serieSinaisVitais`: o filtro devolve array novo,
  // e a marca de "não deu para ler" não sobrevive a ele.
  const sinaisIlegiveis = naoDeuParaLer(d.sinais);
  const serie = serieSinaisVitais(d.sinais);
  const ultimo = serie[serie.length - 1] || null;
  const news = scoreAlertaPrecoce(ultimo);

  // O motor de alertas passa a enxergar a alergia do INTERNADO — antes ele
  // só recebia o texto solto do atendimento do PS.
  // Um contexto só, para as duas telas: a prescrição vigente abaixo e a
  // NovaPrescricao (onde os alertas servem ANTES de assinar).
  const ctx = contextoDoInternado({ paciente: d.paciente, alergias: d.alergias, condicoes: d.condicoes, clearanceRenal: ultimo?.clearance_renal });
  // O motor de alertas nasceu no PS, onde a coluna se chama
  // `medicamento_nome`. No PEP ela é `descricao`. Sem esta ponte os alertas
  // disparam certo mas exibem "undefined" no lugar do medicamento — e
  // alerta que não diz QUAL remédio é alerta inútil.
  const itensParaAlerta = itens.map(i => ({ ...i, medicamento_nome: i.medicamento_nome || i.descricao }));
  const alertas = itens.length ? analisarPrescricaoClinica(itensParaAlerta, ctx, medById, interacoes, incompatY) : [];

  // Reconciliação de ADMISSÃO: o placar aparece na aba para que a pendência
  // seja visível sem entrar nela. Discrepância que só existe dentro da tela
  // certa é discrepância que ninguém vê.
  const recAdmissao = resumoReconciliacao(analisarReconciliacao({
    domiciliares: vigentesDeUso(d.medicamentosUso),
    hospitalares: itens,
    decisoes: decisoesAssinadas(d, "admissao"),
    momento: "admissao",
  }), { usoDomiciliarLevantado: situacaoUsoDomiciliar(d.medicamentosUso).estado !== "sem_registro" });

  const conteudo = (
    <>
        {aba === "visao"      && <Visao d={d} ep={ep} itens={itens} alertas={alertas} ultimo={ultimo} canEdit={canEdit} sb={sb} user={currentUser} onOk={recarregar} />}
        {aba === "admissao"   && <Anamnese sb={sb} episodio={ep} currentUser={currentUser} anamneses={d.anamneses} onPronto={recarregar} />}
        {aba === "prescricao" && (
          prescrevendo
            ? <NovaPrescricao sb={sb} episodio={ep} currentUser={currentUser}
                medById={medById} meds={Object.values(medById)} interacoes={interacoes} incompatY={incompatY}
                ctx={ctx} prescricaoAnterior={presc} itensAnteriores={itens} rascunho={meuRascunho}
                onPronto={() => { setPrescrevendo(false); recarregar(); }}
                onCancelar={() => { setPrescrevendo(false); recarregar(); }} />
            : <Prescricao presc={presc} itens={itens} alertas={alertas} adms={d.administracoes} ep={ep} validacoesFarmacia={d.validacoesFarmacia}
                aprazamentos={d.aprazamentos}
                canEdit={canEdit} sb={sb} user={currentUser} onOk={recarregar}
                rascunho={meuRascunho} rascunhoIlegivel={rascunhoIlegivel}
                onNova={() => setPrescrevendo(true)} />
        )}
        {aba === "adep" && (
          <Adep itens={itens} presc={presc} aprazamentos={d.aprazamentos} adms={d.administracoes}
            ep={ep} canEdit={canEdit} sb={sb} user={currentUser} onOk={recarregar} />
        )}
        {aba === "reconciliacao" && (
          <Reconciliacao sb={sb} episodio={ep} currentUser={currentUser} momento="admissao"
            medicamentosUso={d.medicamentosUso} hospitalares={itens}
            reconciliacoes={d.reconciliacoes} reconciliacaoItens={d.reconciliacaoItens}
            onPronto={recarregar} />
        )}
        {aba === "sinais"     && <Sinais serie={serie} ilegivel={sinaisIlegiveis} ep={ep} canEdit={canEdit} sb={sb} user={currentUser} onOk={recarregar} />}
        {aba === "exames"     && (
          <AbaExames sb={sb} currentUser={currentUser} busy={examesOcupado} setBusy={setExamesOcupado}
            paciente={{ prontuario: ep.prontuario, iniciais: comoExibir(d.paciente) || ep.iniciais }}
            episodioId={ep.id} psAtendimentoId={ep.ps_atendimento_id} onContou={setNExames} />
        )}
        {aba === "escalas"    && <Escalas sb={sb} episodio={ep} escalas={d.escalas} lpp={d.lpp} faixas={d.faixasEscalas} currentUser={currentUser} canEdit={canEdit} onOk={recarregar} />}
        {aba === "sae"        && <SAE sb={sb} episodio={ep} saeCatalogo={d.saeCatalogo} saeHistorico={d.saeHistorico} saeDiagnosticos={d.saeDiagnosticos} saePrescricoes={d.saePrescricoes} saePrescricaoItens={d.saePrescricaoItens} saeChecagem={d.saeChecagem} escalas={d.escalas} lpp={d.lpp} sinais={d.sinais} evolucoes={d.evolucoes} currentUser={currentUser} canEdit={canEdit} onOk={recarregar} />}
        {aba === "timeline"   && <Timeline d={d} />}
        {aba === "alta"       && (
          <>
            {/* A reconciliação de ALTA vive aqui, e não na aba anterior: ela é
                parte do ato de dar alta, e separá-la faria o médico assinar o
                sumário sem ter passado por ela. */}
            <Reconciliacao sb={sb} episodio={ep} currentUser={currentUser} momento="alta"
              medicamentosUso={d.medicamentosUso} hospitalares={itens}
              reconciliacoes={d.reconciliacoes} reconciliacaoItens={d.reconciliacaoItens}
              onPronto={recarregar} />
            <AltaHospitalar sb={sb} d={d} episodio={ep} currentUser={currentUser}
              paciente={{ iniciais: ep.iniciais }} hospital={hospital} onPronto={recarregar} />
          </>
        )}
    </>
  );

  const contagens = {
    admissao: d.anamneses?.length || 0, prescricao: itens.length, sinais: sinaisIlegiveis ? null : serie.length,
    escalas: d.escalas?.length || 0, sae: d.saeDiagnosticos?.length || 0, exames: nExames,
  };
  const pendencias = { reconciliacao: recAdmissao.pendentes || 0 };

  // A barra fica fixa e a alergia vai nela: quem prescreve lá embaixo não
  // depende de ter rolado até o topo. O antigo cartão de alergia (e o
  // cabeçalho do episódio) foram absorvidos pela barra.
  const idade = idadeEmAnos(d.paciente);
  const contexto = {
    local: linhaDoLocal({ leito: ep.leito, setor: ep.setor, dias, cid: ep.cid_principal, motivo: ep.motivo_internacao }),
    news, reconciliacaoPendente: recAdmissao.pendentes || 0,
  };
  return (
    <div>
      {onContexto
        ? <AvisarContexto valor={contexto} onContexto={onContexto} />
        : <BarraDoPaciente iniciais={comoExibir(d.paciente) || ep.iniciais} prontuario={ep.prontuario}
            perfil={idade != null ? `${idade} anos` : null} alergia={alergia} {...contexto} />}
      {news && news.nivel !== "normal" && (
        <div style={{ ...cartao, background: news.nivel === "alto" ? "#f43f5e18" : "#d9770618", borderLeft: `4px solid ${news.nivel === "alto" ? "#f43f5e" : "#d97706"}` }}>
          <strong style={{ fontSize: 13, color: news.nivel === "alto" ? "#f43f5e" : "#d97706" }}>{news.conduta}</strong>
          <div style={{ fontSize: 11.5, color: cor.txt3, marginTop: 4 }}>
            Calculado com {news.parametros} parâmetros da última aferição. Apoio à decisão — não substitui avaliação clínica.
          </div>
        </div>
      )}
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
        <NavLateral aba={aba} onAba={setAba} contagens={contagens} pendencias={pendencias} />
        <div style={{ flex: 1, minWidth: 0 }}>{conteudo}</div>
      </div>
    </div>
  );
}

/**
 * Leva o contexto do episódio para a barra de quem nos contém.
 *
 * ⚠️ É um componente, e não um efeito no corpo do prontuário, porque o
 * contexto só existe DEPOIS dos returns de carregando/erro — e hook depois
 * de return é o que derrubou o PS em 03/12/2026 (ver hooks-na-ordem.test).
 * A chave em texto evita avisar de novo a cada render com o mesmo conteúdo.
 * Ao sair (trocar de aba, outro paciente), avisa `null`: a barra de cima
 * não pode continuar mostrando o NEWS de um prontuário que fechou.
 */
function AvisarContexto({ valor, onContexto }) {
  const chave = JSON.stringify(valor);
  useEffect(() => { onContexto(JSON.parse(chave)); }, [chave, onContexto]);
  useEffect(() => () => onContexto(null), [onContexto]);
  return null;
}

/** As decisões já assinadas na última reconciliação daquele momento. */
function decisoesAssinadas(d, momento) {
  const doMomento = (d.reconciliacoes || []).filter(r => r.momento === momento);
  const substituidas = new Set(doMomento.map(r => r.substitui_id).filter(Boolean));
  const vigente = doMomento.filter(r => !substituidas.has(r.id))
    .sort((a, b) => new Date(b.concluida_em || b.criado_em) - new Date(a.concluida_em || a.criado_em))[0];
  if (!vigente) return {};
  const mapa = {};
  for (const it of (d.reconciliacaoItens || [])) {
    if (it.reconciliacao_id !== vigente.id || !it.decisao) continue;
    const c = chaveMedicamento(it);
    if (c) mapa[c] = { decisao: it.decisao, justificativa: it.justificativa };
  }
  return mapa;
}

// ── VISÃO GERAL ─────────────────────────────────────────────
// Categorias de `pep_anotacoes_enfermagem`. Categorizar não é burocracia:
// é o que permite achar depois "todas as quedas do mês" sem ler texto livre.
const CAT_ANOTACAO = [
  ["eliminacoes", "Eliminações"], ["dieta", "Dieta"], ["dor", "Dor"],
  ["higiene", "Higiene"], ["mobilizacao", "Mobilização"], ["acesso_venoso", "Acesso venoso"],
  ["curativo", "Curativo"], ["dispositivo", "Dispositivo"], ["queda", "Queda"],
  ["orientacao", "Orientação"], ["intercorrencia", "Intercorrência"], ["outro", "Outro"],
];

function Visao({ ep, itens, alertas, ultimo, canEdit, sb, user, onOk }) {
  const [texto, setTexto] = useState("");
  const [categoria, setCategoria] = useState("outro");
  const [salvando, setSalvando] = useState(false);

  const podeAnotar = podeClinico(user, "anotacao_enfermagem");

  async function salvar() {
    if (!texto.trim()) return;
    if (!confirm("A anotação é assinada com data/hora e NÃO pode ser editada nem apagada depois. Confirma?")) return;
    setSalvando(true);
    // Queda e intercorrência marcam a flag que destaca o registro no
    // Paciente 360 — o que precisa saltar aos olhos não pode depender de
    // alguém lembrar de marcar uma caixa.
    await registrarAnotacao(sb, ep, {
      categoria, texto: texto.trim(),
      intercorrencia: categoria === "intercorrencia" || categoria === "queda",
    }, user);
    setTexto(""); setSalvando(false); onOk();
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 14, alignItems: "start" }}>
      <div>
        {alertas.length > 0 && (
          <div style={cartao}>
            <div style={{ ...rotulo, color: "#f43f5e" }}>Alertas de farmácia clínica ({alertas.length})</div>
            {alertas.map((a, i) => (
              <div key={i} style={{ background: FARM_GRAV[a.gravidade].cor + "11", border: `1px solid ${FARM_GRAV[a.gravidade].cor}44`, borderLeft: `4px solid ${FARM_GRAV[a.gravidade].cor}`, borderRadius: 8, padding: "8px 12px", marginBottom: 7 }}>
                <span style={{ fontSize: 9.5, fontWeight: 800, color: FARM_GRAV[a.gravidade].cor, textTransform: "uppercase" }}>{FARM_GRAV[a.gravidade].label}</span>
                <strong style={{ fontSize: 13, marginLeft: 7 }}>{a.titulo}</strong>
                <div style={{ fontSize: 12.5, color: cor.txt3, marginTop: 3 }}>{a.detalhe}</div>
              </div>
            ))}
          </div>
        )}

        <div style={cartao}>
          <div style={rotulo}>Medicação em curso ({itens.length})</div>
          {itens.length === 0
            ? <div style={{ fontSize: 12.5, color: cor.mut }}>Nenhuma prescrição ativa.</div>
            : itens.map(i => (
                <div key={i.id} style={{ display: "flex", gap: 8, alignItems: "baseline", padding: "5px 0", borderBottom: `1px solid ${cor.borda}` }}>
                  <strong style={{ fontSize: 13 }}>{i.descricao}</strong>
                  <span style={{ fontSize: 12, color: cor.txt3 }}>{i.dose} {i.via} {i.frequencia}</span>
                  {i.se_necessario && <span style={{ fontSize: 10, fontWeight: 800, color: "#d97706" }}>SOS</span>}
                </div>
              ))}
        </div>

        {ultimo && (
          <div style={cartao}>
            <div style={rotulo}>Última aferição — {dataHora(ultimo.aferido_em || ultimo.criado_em)}</div>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13 }}>
              {ultimo.pa_sist && <span>PA <strong>{ultimo.pa_sist}/{ultimo.pa_diast || "?"}</strong></span>}
              {ultimo.fc && <span>FC <strong>{ultimo.fc}</strong></span>}
              {ultimo.fr && <span>FR <strong>{ultimo.fr}</strong></span>}
              {ultimo.temp && <span>T <strong>{ultimo.temp}°</strong></span>}
              {ultimo.spo2 && <span>SpO₂ <strong>{ultimo.spo2}%</strong></span>}
            </div>
          </div>
        )}
      </div>

      {canEdit && (
        <div style={{ ...cartao, position: "sticky", top: 10 }}>
          <div style={rotulo}>Anotação de enfermagem</div>
          {podeAnotar ? (
            <>
              <select value={categoria} onChange={e => setCategoria(e.target.value)} style={{ ...inp, marginBottom: 8 }}>
                {CAT_ANOTACAO.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
              </select>
              <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={5}
                placeholder="Fato pontual: evacuou, queda, recusa de dieta, intercorrência…"
                style={{ ...inp, resize: "vertical", fontFamily: "inherit" }} />
              <button onClick={salvar} disabled={salvando || !texto.trim()}
                style={{ ...btn("#2dd4bf"), width: "100%", marginTop: 8, opacity: salvando || !texto.trim() ? .5 : 1 }}>
                {salvando ? "Salvando…" : "Salvar anotação"}
              </button>
              <div style={{ fontSize: 10.5, color: cor.mut, marginTop: 7 }}>
                Assinada como <strong>{assinaturaDe(user).profissional_nome}</strong> com data/hora.
                Registro imutável — confira antes de salvar.
              </div>
            </>
          ) : (
            <div style={{ fontSize: 12, color: "#d97706" }}>{motivoDaRecusa(user, "anotacao_enfermagem")}</div>
          )}
        </div>
      )}
    </div>
  );
}

// ── PRESCRIÇÃO ──────────────────────────────────────────────
/**
 * O selo da farmácia na prescrição.
 *
 * 🔴 QUEM PRESCREVE PRECISA VER A RESSALVA SEM IR À FARMÁCIA. Antes de
 * 17/09/2026 a avaliação farmacêutica não existia; agora ela existe e ficar
 * só na tela da farmácia seria a mesma incomunicação de sempre, com um
 * registro novo.
 */
function SeloFarmacia({ validacoes, prescricao }) {
  const s = situacaoDaValidacao(validacoes, prescricao);
  if (s.estado === "nao_validada" || s.estado === "sem_prescricao") {
    return <span style={{ fontSize: 10.5, color: cor.txt3, border: `1px solid ${cor.borda}`, borderRadius: 99, padding: "1px 8px" }}>farmácia ainda não validou</span>;
  }
  const r = rotuloDaValidacao(s.estado);
  return (
    <span title={s.linha?.observacao || ""} style={{ fontSize: 10.5, fontWeight: 700, color: r.cor, border: `1px solid ${r.cor}66`, background: `${r.cor}14`, borderRadius: 99, padding: "1px 8px" }}>
      farmácia: {r.label.toLowerCase()}{s.linha?.observacao ? " — " + s.linha.observacao : ""}
    </span>
  );
}

function Prescricao({ presc, itens, adms, ep, canEdit, sb, user, validacoesFarmacia, aprazamentos, onOk, onNova, rascunho = null, rascunhoIlegivel = false }) {
  const [aprazando, setAprazando] = useState(null);   // { item, doses, erro }
  const podePrescrever = podeClinico(user, "prescricao_medica") || podeClinico(user, "prescricao_enfermagem");
  const nRasc = Array.isArray(rascunho?.itens) ? rascunho.itens.length : 0;
  // 🔴 COM RASCUNHO, O BOTÃO CONTINUA O RASCUNHO. Abrir uma prescrição em
  // branco ao lado dele faria o médico montar tudo de novo — ou, pior,
  // liberar a nova esquecendo os itens que estavam no rascunho.
  const botaoNova = canEdit && (
    podePrescrever
      ? (rascunho
          ? (
            <div style={{ ...cartao, borderLeft: "4px solid #d97706", background: "#d9770610", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: "#d97706" }}>Você tem uma prescrição sem liberar</div>
                <div style={{ fontSize: 12, color: cor.txt3 }}>
                  {nRasc} item(ns) · salva em {dataHora(rascunho.atualizado_em)} · só você vê. Nada dela chega à farmácia ou à enfermagem antes de liberar.
                </div>
              </div>
              <button onClick={onNova} style={btn("#d97706")}>Continuar rascunho</button>
            </div>
          )
          : <button onClick={onNova} style={{ ...btn("#2dd4bf"), marginBottom: 14 }}>+ Nova prescrição</button>)
      : <div style={{ ...cartao, fontSize: 12, color: "#d97706", background: "#d9770612" }}>{motivoDaRecusa(user, "prescricao_medica")}</div>
  );
  const avisoIlegivel = rascunhoIlegivel && canEdit && podePrescrever && (
    <div role="status" style={{ ...cartao, fontSize: 12, color: "#d97706", background: "#d9770612" }}>
      Não consegui verificar se você tem uma prescrição sem liberar para este paciente. Se começar uma nova e já houver rascunho, o banco recusa a segunda.
    </div>
  );

  if (!presc) return (
    <div>
      {avisoIlegivel}
      {botaoNova}
      <div style={{ ...cartao, fontSize: 12.5, color: cor.mut }}>Nenhuma prescrição assinada para esta internação.</div>
    </div>
  );

  const hoje = new Date();
  // 🔴 Administrações não lidas não são "nenhuma dose dada": a grade abaixo
  // diria ATRASADA de dose que pode já ter sido dada, e quem vê atrasada
  // administra. A mesma regra da ADEP (`adep.js`).
  const admsIlegiveis = naoDeuParaLer(adms);
  async function suspender(item) {
    const motivo = prompt(`Suspender "${item.descricao}". Motivo:`);
    if (motivo === null) return;
    await eventoDoItem(sb, ep, item, "suspenso", motivo, user);
    onOk();
  }
  /**
   * Abre o aprazamento com a sugestão — que a enfermagem ajusta.
   *
   * ⚠️ A sugestão parte do INÍCIO DA PRESCRIÇÃO, não das 06h. Uma
   * medicação 8/8h iniciada às 22h vira 22h, 06h, 14h — que é o que de
   * fato acontece na enfermaria, e é o que evita a enfermagem corrigir
   * a mesma coisa toda vez.
   */
  function abrirAprazamento(item) {
    // 🔴 O PAINEL MOSTRA EXATAMENTE O QUE VAI SER SUBSTITUÍDO — e não
    // todas as vigentes. A regra (e o porquê) está em `dosesSubstituiveis`.
    const jaTem = dosesSubstituiveis(dosesVigentes(aprazamentos, item.id), adms);
    const sugeridas = horariosSugeridos(item, presc.inicio_em || presc.assinada_em);
    setAprazando({
      item,
      doses: (jaTem?.length ? jaTem.map(d => ({ ...d, previsto_para: new Date(d.previsto_para) })) : sugeridas),
      reaprazando: !!jaTem?.length,
      motivo: "",
      erro: "",
    });
  }

  async function confirmarAprazamento() {
    const { item, doses, reaprazando, motivo } = aprazando;
    const prof = { nome: user?.name, ...assinaturaDe(user) };
    const r = conferirAprazamento({ item, doses, profissional: prof });
    if (r) { setAprazando(a => ({ ...a, erro: r })); return; }
    // 🔴 REAPRAZAR EXIGE MOTIVO, e o mesmo mínimo do banco: a grade mudou
    // para quem está na enfermaria, e "por que a dose das 18h sumiu" é a
    // pergunta que aparece depois.
    if (reaprazando && String(motivo).trim().length < MIN_MOTIVO) {
      setAprazando(a => ({ ...a, erro: `Diga por que está reaprazando (ao menos ${MIN_MOTIVO} caracteres). A grade muda para quem está na enfermaria.` }));
      return;
    }

    const linhas = linhasDoAprazamento({
      item, episodio: ep, doses: aprazando.doses, profissional: prof,
      observacao: reaprazando ? motivo : null,
    });

    // 🔴 REAPRAZAR VAI NUMA CHAMADA SÓ — ver `reaprazarDoses`.
    //
    // Era cancelar e depois inserir, em dois pedidos. No demo o
    // cancelamento gravou, a inserção falhou, e o paciente ficou com a
    // grade de medicação VAZIA. Entre dois pedidos HTTP não há transação;
    // dentro da função do banco há.
    const g = reaprazando
      ? await reaprazarDoses(sb, item.id, motivo, linhas, user)
      : await aprazarDoses(sb, linhas, user);
    if (!g.ok) { setAprazando(a => ({ ...a, erro: g.erro })); return; }
    setAprazando(null);
    onOk();
  }

  async function administrar(item) {
    if (!confirm(`Registrar administração de "${item.descricao}" agora?`)) return;
    // Nomes conforme `pep_administracoes`: `item_id` e `descricao`.
    // (No módulo do PS as colunas equivalentes chamam-se
    // `prescricao_item_id` e `medicamento_nome` — as duas tabelas nasceram
    // em momentos diferentes e não convergiram.)
    // 🔴 QUAL DOSE ESTA ADMINISTRAÇÃO CUMPRIU — e isto substitui uma
    // inferência. Sem o elo, `checarAprazamento` ADIVINHA ("o último
    // horário previsto igual ou anterior"), e adivinhar erra quando há
    // dose extra, dose fora do plano ou duas no mesmo turno.
    //
    // `pep_administracoes.aprazamento_id` e `previsto_para` existem desde
    // a pep-fase1, com zero usos até hoje.
    const cumprida = doseQueEstaSendoCumprida(
      (dosesVigentes(aprazamentos, item.id) || []).map(d => ({
        ...d,
        administrado: adms.some(a => String(a.aprazamento_id) === String(d.id)
          && (a.status || "administrado") === "administrado"),
      })), new Date());
    await registrarAdministracao(sb, ep, {
      item_id: item.id, prescricao_id: item.prescricao_id,
      medicamento_id: item.medicamento_id || null,
      descricao: item.descricao, dose: item.dose, via: item.via, status: "administrado",
      // ⚠️ `null` quando nenhuma dose aprazada está aberta, e isso é
      // legítimo: dose extra, SOS, administração fora do plano. Forçar um
      // casamento inventaria que a dose das 14h foi dada.
      aprazamento_id: cumprida?.id ?? null,
      previsto_para: cumprida?.previsto_para ?? null,
    }, user);
    onOk();
  }

  /**
   * O painel de aprazamento.
   *
   * ⚠️ A enfermagem AJUSTA a sugestão — ela não é imposta. Quem conhece a
   * rotina da unidade é quem está lá: horário de visita, troca de turno,
   * jejum para exame. Um sistema que só aceitasse os horários que ele
   * mesmo calculou seria contornado no papel.
   */
  const painelAprazamento = aprazando && (() => {
    const { item, doses, reaprazando, motivo, erro } = aprazando;
    const avisos = divergenciasDeFrequencia(item, doses);
    const setDose = (i, hhmmNovo) => setAprazando(a => {
      const [h, m] = String(hhmmNovo).split(":").map(Number);
      const novas = a.doses.map((d, k) => {
        if (k !== i) return d;
        const x = new Date(d.previsto_para);
        x.setHours(h || 0, m || 0, 0, 0);
        return { ...d, previsto_para: x };
      });
      return { ...a, doses: novas, erro: "" };
    });
    const porDia = {};
    doses.forEach((d, i) => {
      const dia = diaLocal(d.previsto_para);
      (porDia[dia] ||= []).push({ d, i });
    });

    return (
      <div onClick={() => setAprazando(null)}
        style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300 }}>
        <div onClick={e => e.stopPropagation()}
          style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: "1.4rem", width: 620, maxWidth: "95vw", maxHeight: "90vh", overflowY: "auto" }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>
            {reaprazando ? "Reaprazar" : "Aprazar"} — {item.descricao}
          </div>
          <div style={{ fontSize: 12, color: cor.txt3, marginBottom: 12 }}>
            {item.dose} · {item.via} · {item.frequencia}
          </div>
          <p style={{ margin: "0 0 12px", fontSize: 12, color: cor.txt3, lineHeight: 1.5 }}>
            Os horários abaixo são uma sugestão a partir do início da prescrição — ajuste
            conforme a rotina da unidade. Aprazar é ato de enfermagem: vai assinado com o
            seu conselho e registro.
          </p>

          {Object.entries(porDia).slice(0, 3).map(([dia, lista]) => (
            <div key={dia} style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 10.5, color: cor.txt3, fontWeight: 700, marginBottom: 4 }}>{dia}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {lista.map(({ d, i }) => (
                  <input key={i} type="time" value={hhmm(d.previsto_para)}
                    onChange={e => setDose(i, e.target.value)}
                    style={{ background: "var(--input-bg)", border: "1px solid var(--border)", borderRadius: 6, padding: "6px 8px", color: "var(--text)", fontSize: 13 }} />
                ))}
              </div>
            </div>
          ))}
          {Object.keys(porDia).length > 3 && (
            <div style={{ fontSize: 11, color: cor.txt3, marginBottom: 10 }}>
              … e mais {Object.keys(porDia).length - 3} dia(s), com os mesmos horários.
            </div>
          )}

          {/* ⚠️ AVISO, NÃO RECUSA: o número de doses pode legitimamente
              diferir da frequência, e a enfermagem conhece o serviço. */}
          {avisos.map((a, i) => (
            <div key={i} style={{ fontSize: 11.5, color: "#d97706", marginBottom: 4, lineHeight: 1.5 }}>{a}</div>
          ))}

          {reaprazando && (
            <>
              <div style={{ fontSize: 11.5, color: "#d97706", fontWeight: 600, margin: "8px 0", lineHeight: 1.5 }}>
                As doses futuras ainda não administradas serão canceladas e substituídas.
                As que já foram dadas ficam como estão — o plano não reescreve o fato.
              </div>
              <input value={motivo} onChange={e => setAprazando(a => ({ ...a, motivo: e.target.value, erro: "" }))}
                placeholder="Por que está reaprazando?"
                style={{ background: "var(--input-bg)", border: "1px solid var(--border)", borderRadius: 6, padding: "8px 10px", color: "var(--text)", fontSize: 13, width: "100%", boxSizing: "border-box", marginBottom: 8 }} />
            </>
          )}

          {erro && <div style={{ fontSize: 11.5, color: "#f43f5e", fontWeight: 600, marginBottom: 8, lineHeight: 1.5 }}>{erro}</div>}

          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 10 }}>
            <button onClick={() => setAprazando(null)} style={btn("var(--surface-2)")}>Cancelar</button>
            <button onClick={confirmarAprazamento} style={btn("#6366f1")}>
              {reaprazando ? "Reaprazar" : "Aprazar"} {doses.length} dose(s)
            </button>
          </div>
        </div>
      </div>
    );
  })();

  return (
    <div>
      {avisoIlegivel}
      {botaoNova}
      {painelAprazamento}
      {admsIlegiveis && (
        <div role="alert" style={{ ...cartao, borderLeft: "4px solid #f43f5e", fontSize: 12.5, color: "#f43f5e", fontWeight: 600, lineHeight: 1.5 }}>
          Não consegui ler as administrações deste paciente. Os horários abaixo NÃO dizem quais doses já foram
          dadas, e o registro de administração fica bloqueado até recarregar.
        </div>
      )}
      <div style={{ ...cartao, display: "flex", gap: 12, alignItems: "baseline", flexWrap: "wrap" }}>
        <strong style={{ fontSize: 13.5 }}>Prescrição {presc.tipo === "enfermagem" ? "de enfermagem" : "médica"} de {fmtDataBR(presc.data_referencia)}</strong>
        <SeloFarmacia validacoes={validacoesFarmacia} prescricao={presc} />
        <span style={{ fontSize: 12, color: cor.txt3 }}>assinada por {presc.prescritor_nome || presc.usuario} em {dataHora(presc.assinada_em)}</span>
      </div>

      {/* Em grupos, como no Tasy: Nutrição; Soluções e medicamentos;
          Gasoterapia; Cuidados e procedimentos (`agruparItens`). */}
      {agruparItens(itens).map(gr => (
        <div key={gr.chave}>
          <div style={{ ...rotulo, color: "#38bdf8", margin: "4px 0 8px" }}>{gr.titulo}</div>
      {gr.itens.map(({ item }) => {
        // Soro e O₂ contínuos não têm horário de dose: não se aprazam, e a
        // grade abaixo fica vazia de propósito (`horariosDoDia` sem frequência).
        const semHorario = item.se_necessario || item.continuo;
        // 🔴 O APRAZADO MANDA SOBRE O DERIVADO. Quem decide a hora da dose
        // é a enfermagem; a âncora de 06h é palpite do sistema, e só vale
        // enquanto ninguém aprazou.
        const apraz = horariosDoItemNoDia(aprazamentos, item, hoje);

        // 🔴 `inicio_em` ENTRA AQUI, e era o que faltava para a grade parar
        // de inventar dose atrasada. Medido em 15/10/2026: paciente
        // internado às 22h com medicação 8/8h abria o primeiro dia com
        // DUAS doses atrasadas — de horários que passaram antes de a
        // prescrição existir.
        //
        // ⚠️ A coluna era gravada em toda prescrição assinada desde sempre
        // e nunca tinha sido lida.
        const derivados = horariosDoDia(item, hoje, 6, presc.inicio_em);
        const horarios = apraz.origem === "aprazado" ? apraz.horarios : derivados;
        const doItem = adms.filter(a => a.item_id === item.id);
        const grade = checarAprazamento(horarios, doItem, hoje);
        return (
          <div key={item.id} style={cartao}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 13.5 }}>{item.descricao}</strong>
              <span style={{ fontSize: 12, color: cor.txt3 }}>{resumoDoItem(item)}</span>
              {item.se_necessario && <span style={{ fontSize: 10, fontWeight: 800, color: "#d97706" }}>SE NECESSÁRIO</span>}
              {item.continuo && <span style={{ fontSize: 10, fontWeight: 800, color: "#38bdf8" }}>CONTÍNUO</span>}
              {/* 🔴 A ORIGEM DO HORÁRIO APARECE. Um horário APRAZADO foi
                  combinado por alguém e tem nome; um DERIVADO é palpite do
                  sistema. Mostrar os dois iguais faria a enfermagem confiar
                  no palpite como confia no combinado. */}
              {!semHorario && apraz.origem === "aprazado" && (
                <span title={apraz.doses?.[0]?.aprazado_por ? `aprazado por ${apraz.doses[0].aprazado_por}${apraz.doses[0].conselho ? ` · ${apraz.doses[0].conselho} ${apraz.doses[0].registro_conselho || ""}` : ""}` : "aprazado"}
                  style={{ fontSize: 10, fontWeight: 800, color: "#34d399" }}>APRAZADO</span>
              )}
              {!semHorario && apraz.origem === "sem_aprazamento" && (
                <span title="Horários derivados da frequência, a partir das 06h. Não foram combinados por ninguém."
                  style={{ fontSize: 10, fontWeight: 700, color: "var(--text-muted)" }}>horário sugerido</span>
              )}
              {!semHorario && apraz.origem === "indisponivel" && (
                <span title="Não foi possível ler o aprazamento deste episódio. Os horários abaixo são derivados, e pode haver aprazamento que a tela não mostrou."
                  style={{ fontSize: 10, fontWeight: 700, color: "#f43f5e" }}>aprazamento não lido</span>
              )}
              {canEdit && (
                <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                  {!semHorario && (
                    <button onClick={() => abrirAprazamento(item)} style={btn("#6366f1")}>
                      {apraz.origem === "aprazado" ? "Reaprazar" : "Aprazar"}
                    </button>
                  )}
                  {!admsIlegiveis && <button onClick={() => administrar(item)} style={btn("#34d399")}>Administrar</button>}
                  <button onClick={() => suspender(item)} style={btn("#f43f5e")}>Suspender</button>
                </span>
              )}
            </div>
            {grade.length > 0 && (
              <div style={{ display: "flex", gap: 6, marginTop: 9, flexWrap: "wrap" }}>
                {grade.map((g, k) => {
                  // Três situações, não duas. "Dada com atraso" não pode
                  // parecer nem com "no horário" nem com "não dada".
                  if (admsIlegiveis) {
                    return (
                      <span key={k} title="não sei se foi administrada — as administrações não foram lidas"
                        style={{ fontSize: 11.5, fontWeight: 700, fontFamily: "JetBrains Mono, monospace", padding: "3px 9px",
                                 borderRadius: 99, background: "var(--bg-2)", border: `1px dashed ${cor.borda}`, color: cor.txt3 }}>
                        {hora(g.horario)} ?
                      </span>
                    );
                  }
                  const c = g.administradoComAtraso ? "#d97706" : g.administrado ? "#34d399" : g.atrasado ? "#f43f5e" : null;
                  const t = g.administradoComAtraso ? "administrada COM ATRASO"
                          : g.administrado ? "administrada no horário"
                          : g.atrasado ? "ATRASADA — ainda não administrada" : "pendente";
                  return (
                    <span key={k} title={t}
                      style={{ fontSize: 11.5, fontWeight: 700, fontFamily: "JetBrains Mono, monospace",
                               padding: "3px 9px", borderRadius: 99,
                               background: c ? c + "22" : "var(--bg-2)",
                               border: `1px solid ${c ? c + "66" : cor.borda}`,
                               color: c || cor.txt3 }}>
                      {hora(g.horario)}{g.administradoComAtraso ? " ✓⏱" : g.administrado ? " ✓" : g.atrasado ? " ⚠" : ""}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
        </div>
      ))}
    </div>
  );
}

// ── SINAIS VITAIS ───────────────────────────────────────────
/**
 * 🔴 `o2_dispositivo` e `o2_fluxo` existiam no banco desde
 * `migracao-pep-sinais-spo2.sql` e NÃO tinham campo — colunas sem input,
 * e coluna vazia não dá erro.
 *
 * Não entram no escore (o NEWS pontua O₂ sim/não, não o fluxo), mas
 * entram no registro: "em O₂" sem dizer sob o quê não permite comparar
 * a aferição de agora com a de duas horas atrás, que é como se decide
 * desmame.
 *
 * A lista mora em `prescricao-grupos.js` desde 12/2026: a gasoterapia
 * PRESCRITA usa o mesmo vocabulário, e duas cópias divergiriam.
 */
export { DISPOSITIVOS_O2 };

const CAMPOS_SV = [
  ["pa_sist", "PA sist"], ["pa_diast", "PA diast"], ["fc", "FC"], ["fr", "FR"],
  ["temp", "Temp °C"], ["spo2", "SpO₂ %"], ["glicemia", "Glicemia"], ["dor", "Dor 0-10"],
];

function Sinais({ serie, ilegivel = false, ep, canEdit, sb, user, onOk }) {
  const [f, setF] = useState({});
  const [salvando, setSalvando] = useState(false);
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));

  async function salvar() {
    const sv = {};
    for (const [k] of CAMPOS_SV) if (f[k] !== "" && f[k] != null) sv[k] = Number(f[k]);
    if (!Object.keys(sv).length) return;
    setSalvando(true);
    const corpo = {
      ...sv,
      consciencia: f.consciencia || "A",
      o2_suplementar: !!f.o2_suplementar,
      // Dispositivo e fluxo só fazem sentido com O₂ ligado: gravá-los
      // soltos deixaria "cateter nasal" num paciente em ar ambiente.
      o2_dispositivo: f.o2_suplementar ? (f.o2_dispositivo || null) : null,
      o2_fluxo: f.o2_suplementar && f.o2_fluxo !== "" && f.o2_fluxo != null
        ? Number(f.o2_fluxo) : null,
    };
    // 🔴 O ESCORE VAI CARIMBADO, e as colunas existiam desde a pep-fase1
    // sem ninguém escrever nelas. É o que o sistema DISSE no momento da
    // aferição — e é por ele que alguém decidiu (ou não) chamar o médico.
    // A tela segue mostrando o escore recalculado, para uma correção na
    // fórmula valer para trás; o carimbo é o registro, não a verdade.
    const n = scoreAlertaPrecoce(corpo);
    if (n) { corpo.score_alerta = n.score; corpo.escala_alerta = ESCALA_ALERTA; }
    await registrarSinais(sb, ep, corpo, user);
    setF({}); setSalvando(false); onOk();
  }

  // ⚠️ `o2_suplementar` entra na PRÉVIA também: sem isso a tela mostraria
  // um NEWS e gravaria outro, dois pontos acima.
  const previa = scoreAlertaPrecoce({ ...f, consciencia: f.consciencia || "A", o2_suplementar: !!f.o2_suplementar });

  return (
    <div>
      {canEdit && (
        <div style={cartao}>
          <div style={rotulo}>Nova aferição</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 8 }}>
            {CAMPOS_SV.map(([k, lbl]) => (
              <div key={k}>
                <label style={{ fontSize: 10.5, color: cor.mut }}>{lbl}</label>
                <input type="number" step="any" value={f[k] ?? ""} onChange={e => set(k, e.target.value)} style={inp} />
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
            <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
              <input type="checkbox" checked={!!f.o2_suplementar} onChange={e => set("o2_suplementar", e.target.checked)} />
              Em O₂ suplementar <strong style={{ color: "#d97706" }}>(+2 no NEWS)</strong>
            </label>
            {/* Só aparecem com o O₂ ligado — e num container fixo, para o
                campo ao lado não remontar quando eles somem. */}
            <div key="o2-detalhe" style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {f.o2_suplementar && (<>
                <select value={f.o2_dispositivo || ""} onChange={e => set("o2_dispositivo", e.target.value)}
                  style={{ ...inp, width: 170 }}>
                  <option value="">— dispositivo —</option>
                  {DISPOSITIVOS_O2.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <input type="number" step="any" min="0" placeholder="L/min"
                  value={f.o2_fluxo ?? ""} onChange={e => set("o2_fluxo", e.target.value)}
                  style={{ ...inp, width: 90 }} />
              </>)}
            </div>
            {previa && (
              <span style={{ fontSize: 12, fontWeight: 700, color: previa.nivel === "alto" ? "#f43f5e" : previa.nivel === "medio" ? "#d97706" : "#34d399" }}>
                NEWS previsto: {previa.score} ({previa.nivel})
              </span>
            )}
            <button onClick={salvar} disabled={salvando} style={{ ...btn("#2dd4bf"), marginLeft: "auto" }}>
              {salvando ? "Salvando…" : "Registrar aferição"}
            </button>
          </div>
        </div>
      )}

      <Suspense fallback={<div style={{ ...cartao, fontSize: 12.5, color: cor.mut }}>Carregando gráfico…</div>}>
        <GraficoSinais serie={serie} ilegivel={ilegivel} episodio={ep} />
      </Suspense>

      <div style={cartao}>
        <div style={rotulo}>Série ({ilegivel ? "não lida" : `${serie.length} aferições`})</div>
        {ilegivel
          ? <div role="alert" style={{ fontSize: 12.5, color: "#f43f5e", fontWeight: 600 }}>{avisoDeFalha("as aferições de sinais vitais")}</div>
          : serie.length === 0
          ? <div style={{ fontSize: 12.5, color: cor.mut }}>Nenhuma aferição registrada nesta internação.</div>
          : [...serie].reverse().map(s => {
              const n = scoreAlertaPrecoce(s);
              return (
                <div key={s.id} style={{ display: "flex", gap: 14, alignItems: "baseline", padding: "6px 0", borderBottom: `1px solid ${cor.borda}`, fontSize: 12.5, flexWrap: "wrap" }}>
                  <span style={{ fontFamily: "JetBrains Mono, monospace", color: cor.txt3, minWidth: 92 }}>{dataHora(s.aferido_em || s.criado_em)}</span>
                  {s.pa_sist && <span>PA {s.pa_sist}/{s.pa_diast || "?"}</span>}
                  {s.fc && <span>FC {s.fc}</span>}
                  {s.fr && <span>FR {s.fr}</span>}
                  {s.temp && <span>T {s.temp}°</span>}
                  {s.spo2 && <span>SpO₂ {s.spo2}%</span>}
                  {n && <span style={{ marginLeft: "auto", fontWeight: 800, color: n.nivel === "alto" ? "#f43f5e" : n.nivel === "medio" ? "#d97706" : "#34d399" }}>NEWS {n.score}</span>}
                </div>
              );
            })}
      </div>
    </div>
  );
}

// ── LINHA DO TEMPO ──────────────────────────────────────────
function Timeline({ d }) {
  const eventos = timelineEpisodio(d);
  if (!eventos.length) return <div style={{ ...cartao, fontSize: 12.5, color: cor.mut }}>Nada registrado nesta internação ainda.</div>;
  return (
    <div style={cartao}>
      {eventos.map((e, i) => (
        <div key={i} style={{ display: "flex", gap: 12, paddingBottom: 14, position: "relative" }}>
          <div style={{ width: 10, height: 10, borderRadius: 99, background: e.cor, marginTop: 4, flexShrink: 0 }} />
          {i < eventos.length - 1 && <div style={{ position: "absolute", left: 4.5, top: 16, bottom: 0, width: 1, background: cor.borda }} />}
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, color: cor.mut, fontFamily: "JetBrains Mono, monospace" }}>{dataHora(e.quando)} · {e.modulo}</div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{e.titulo}</div>
            {e.detalhe && <div style={{ fontSize: 12.5, color: cor.txt3, whiteSpace: "pre-wrap" }}>{e.detalhe}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}
