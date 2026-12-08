// ═══════════════════════════════════════════════════════════
// DIAGNÓSTICOS — o item "Diagnóstico" do prontuário do Tasy
//
// O CID de entrada da internação fica no topo, como está (é o que vai para
// a AIH). Abaixo, a lista de problemas do PACIENTE: diagnósticos desta e de
// outras internações, comorbidades e antecedentes. Regras e textos em
// diagnosticos.js; aqui, só a tela.
// ═══════════════════════════════════════════════════════════

import { useState } from "react";
import {
  listaDeProblemas, acoesDe, ROTULO_ACAO, CATEGORIAS_REGISTRAVEIS, CERTEZAS, GRAVIDADES,
  FORMULARIO_VAZIO, validarCondicao, dadosDaCondicao, dadosDaMudanca, formularioDe,
  formatarCid, detalheDe,
} from "./diagnosticos.js";
import { registrarCondicao, dataLocalISO } from "./dados.js";
import { fmtDataBR } from "../util/datas.js";

const cor = { borda: "var(--border)", sup: "var(--surface)", txt: "var(--text)", txt3: "var(--text-3)", mut: "var(--text-muted)" };
const cartao = { background: cor.sup, border: `1px solid ${cor.borda}`, borderRadius: 10, padding: "14px 16px", marginBottom: 14 };
const inp = { background: "var(--input-bg)", border: `1px solid ${cor.borda}`, borderRadius: 6, padding: "8px 10px", color: cor.txt, fontSize: 13, outline: "none", width: "100%", boxSizing: "border-box" };
const lbl = { fontSize: 10.5, color: cor.mut, display: "block", marginBottom: 3 };
const rotulo = { fontSize: 10.5, fontWeight: 800, letterSpacing: ".06em", textTransform: "uppercase", color: cor.mut, margin: "4px 0 8px" };
const btn = c => ({ background: "transparent", border: `1px solid ${c}66`, borderRadius: 5, padding: "3px 9px", color: c, cursor: "pointer", fontSize: 11.5, fontWeight: 700 });
const btnPrimario = { background: "var(--accent, #6366f1)", border: "none", borderRadius: 6, padding: "8px 14px", color: "#fff", cursor: "pointer", fontSize: 12.5, fontWeight: 700 };
// O botão que GRAVA diz o que acontece — "Confirmar" duas vezes na tela (na linha e no painel) é ambíguo.
const ROTULO_GRAVAR = { confirmar: "Gravar como confirmado", descartar: "Gravar como descartado", resolver: "Gravar como resolvido" };
const COR_ACAO = { confirmar: "#10b981", descartar: "#94a3b8", resolver: "#0ea5e9", corrigir: "#d97706" };
// fmtDataBR lê só-dia como dia local e carimbo pelo relógio local — cortar o
// carimbo em 10 caracteres daria o dia UTC (amanhã, depois das 21h).
const fmt = d => (d ? fmtDataBR(String(d)) : "");

function Tag({ children, c }) {
  return <span style={{ fontSize: 10, fontWeight: 800, padding: "1px 6px", borderRadius: 4, background: c + "22", color: c, border: `1px solid ${c}55`, marginLeft: 6, whiteSpace: "nowrap" }}>{children}</span>;
}

/** O formulário de registrar — e de corrigir, quando `anterior` vem. */
function Formulario({ inicial, anterior, ativos, gravando, onGravar, onCancelar }) {
  const [f, setF] = useState(inicial);
  const [motivo, setMotivo] = useState("");
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const hoje = dataLocalISO();
  const { erros, avisos } = validarCondicao(f, { ativos, hoje, ignorarId: anterior?.id ?? null });
  const [tentou, setTentou] = useState(false);

  function gravar(e) {
    e.preventDefault();
    setTentou(true);
    if (erros.length) return;
    onGravar(f, motivo);
  }

  return (
    <form onSubmit={gravar} style={{ ...cartao, borderLeft: `4px solid ${anterior ? "#d97706" : "var(--accent, #6366f1)"}` }}>
      <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 10 }}>
        {anterior ? `Corrigir: ${[formatarCid(anterior.cid), anterior.descricao].filter(Boolean).join(" — ")}` : "Registrar diagnóstico ou comorbidade"}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        <div>
          <label htmlFor="dg-categoria" style={lbl}>Tipo</label>
          <select id="dg-categoria" value={f.categoria} onChange={e => set("categoria", e.target.value)} style={inp}>
            {CATEGORIAS_REGISTRAVEIS.map(c => <option key={c.chave} value={c.chave}>{c.rotulo}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="dg-cid" style={lbl}>CID-10</label>
          <input id="dg-cid" value={f.cid} onChange={e => set("cid", e.target.value)} placeholder="Ex.: J18.9" maxLength={6} style={inp} />
        </div>
        <div style={{ gridColumn: "span 2" }}>
          <label htmlFor="dg-descricao" style={lbl}>Descrição</label>
          <input id="dg-descricao" value={f.descricao} onChange={e => set("descricao", e.target.value)} placeholder="Ex.: Pneumonia adquirida na comunidade" style={inp} />
        </div>
        {f.categoria === "diagnostico" && (
          <div>
            <label htmlFor="dg-certeza" style={lbl}>Hipótese ou confirmado?</label>
            <select id="dg-certeza" value={f.certeza} onChange={e => set("certeza", e.target.value)} style={inp}>
              <option value="">Escolha…</option>
              {Object.entries(CERTEZAS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="dg-inicio" style={lbl}>Desde (opcional)</label>
          <input id="dg-inicio" type="date" max={hoje} value={f.inicio} onChange={e => set("inicio", e.target.value)} style={inp} />
        </div>
        <div>
          <label htmlFor="dg-gravidade" style={lbl}>Gravidade (opcional)</label>
          <select id="dg-gravidade" value={f.gravidade} onChange={e => set("gravidade", e.target.value)} style={inp}>
            <option value="">—</option>
            {GRAVIDADES.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <label htmlFor="dg-obs" style={lbl}>Observação (opcional)</label>
          <input id="dg-obs" value={f.observacao} onChange={e => set("observacao", e.target.value)} style={inp} />
        </div>
        {anterior && (
          <div style={{ gridColumn: "1 / -1" }}>
            <label htmlFor="dg-motivo" style={lbl}>O que estava errado? (fica no histórico)</label>
            <input id="dg-motivo" value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ex.: CID digitado errado" style={inp} />
          </div>
        )}
      </div>
      {tentou && erros.length > 0 && <div role="alert" style={{ marginTop: 10, fontSize: 12.5, color: "#f43f5e", fontWeight: 600 }}>{erros.join(" ")}</div>}
      {avisos.length > 0 && <div style={{ marginTop: 10, fontSize: 12.5, color: "#d97706", fontWeight: 600 }}>⚠ {avisos.join(" ")}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button type="submit" disabled={gravando} style={{ ...btnPrimario, opacity: gravando ? 0.6 : 1 }}>
          {gravando ? "Gravando…" : anterior ? "Gravar correção" : "Registrar"}
        </button>
        <button type="button" onClick={onCancelar} style={btn("#94a3b8")}>Cancelar</button>
      </div>
    </form>
  );
}

function Linha({ r, canEdit, onAcao }) {
  const acoes = canEdit ? acoesDe(r) : [];
  const hipotese = r.categoria === "diagnostico" && r.certeza === "hipotese";
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 0", borderTop: `1px solid ${cor.borda}` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700 }}>
          {r.cidTexto && <span style={{ fontFamily: "JetBrains Mono, monospace", marginRight: 8 }}>{r.cidTexto}</span>}
          {r.descricao}
          {hipotese && <Tag c="#d97706">HIPÓTESE</Tag>}
          {r.nestaInternacao && <Tag c="#6366f1">nesta internação</Tag>}
        </div>
        <div style={{ fontSize: 11.5, color: cor.txt3, marginTop: 2 }}>
          {[detalheDe(r, fmt), r.profissional_nome && `registrado por ${r.profissional_nome} em ${fmt(r.criado_em)}`, r.observacao]
            .filter(Boolean).join(" · ")}
        </div>
      </div>
      {acoes.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          {acoes.map(a => (
            <button key={a} type="button" onClick={() => onAcao(r, a)} style={btn(COR_ACAO[a])}
              aria-label={`${ROTULO_ACAO[a]} ${[r.cidTexto, r.descricao].filter(Boolean).join(" ")}`}>
              {ROTULO_ACAO[a]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Diagnosticos({ condicoes, ep, canEdit, sb, user, onOk }) {
  const [form, setForm] = useState(null);         // null | { inicial, anterior }
  const [pendente, setPendente] = useState(null); // { r, acao } — confirmar/resolver/descartar
  const [motivo, setMotivo] = useState("");
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");

  const lista = listaDeProblemas(condicoes, { episodioId: ep?.id ?? null });
  const ativosPlanos = lista.ativos.flatMap(g => g.itens);

  async function gravar(dados, recado) {
    setGravando(true); setErro(""); setOk("");
    try {
      await registrarCondicao(sb, ep.prontuario, dados, user);
      setForm(null); setPendente(null); setMotivo("");
      setOk(recado);
      onOk?.();
    } catch (e) {
      setErro(e?.message || "Não foi gravado.");
    } finally {
      setGravando(false);
    }
  }

  function onGravarFormulario(f, motivoCorrecao) {
    const hoje = dataLocalISO();
    if (form?.anterior) {
      const { dados, erro: e } = dadosDaMudanca(form.anterior, "corrigir", { motivo: motivoCorrecao, formulario: f, hoje, ativos: ativosPlanos });
      if (e) { setErro(e); return; }
      gravar(dados, "Correção gravada. O registro anterior continua no histórico.");
    } else {
      gravar(dadosDaCondicao(f, { episodioId: ep?.id ?? null }), "Registrado.");
    }
  }

  function onAcao(r, acao) {
    setErro(""); setOk("");
    if (acao === "corrigir") { setPendente(null); setForm({ inicial: formularioDe(r), anterior: r }); return; }
    setForm(null); setMotivo(""); setPendente({ r, acao });
  }

  function confirmarPendente() {
    const { dados, erro: e } = dadosDaMudanca(pendente.r, pendente.acao, { motivo, hoje: dataLocalISO() });
    if (e) { setErro(e); return; }
    const recado = { confirmar: "Diagnóstico confirmado.", descartar: "Hipótese descartada.", resolver: "Marcado como resolvido." }[pendente.acao];
    gravar(dados, recado);
  }

  return (
    <div>
      <div style={cartao}>
        <div style={rotulo}>Diagnóstico de entrada da internação</div>
        {ep?.cid_principal || ep?.motivo_internacao ? (
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>
            {ep.cid_principal && <span style={{ fontFamily: "JetBrains Mono, monospace", marginRight: 8 }}>{formatarCid(ep.cid_principal)}</span>}
            {ep.motivo_internacao}
          </div>
        ) : (
          <div style={{ fontSize: 12.5, color: cor.mut }}>Sem CID de entrada registrado na abertura da internação.</div>
        )}
        <div style={{ fontSize: 11, color: cor.txt3, marginTop: 4 }}>Definido na abertura da internação — é o CID que segue para a AIH.</div>
      </div>

      {lista.falhou ? (
        <div role="alert" style={{ ...cartao, borderLeft: "4px solid #f43f5e", fontSize: 12.5, color: "#f43f5e", fontWeight: 600, lineHeight: 1.5 }}>
          Não foi possível ler a lista de problemas deste paciente. Ela pode ter diagnósticos registrados que não
          aparecem aqui — recarregue a tela antes de registrar, para não duplicar.
        </div>
      ) : (
        <>
          {erro && <div role="alert" style={{ ...cartao, fontSize: 12.5, color: "#f43f5e", fontWeight: 600 }}>{erro}</div>}
          {ok && <div role="status" style={{ ...cartao, fontSize: 12.5, color: "#10b981", fontWeight: 600 }}>{ok}</div>}

          {canEdit && !form && (
            <div style={{ marginBottom: 14 }}>
              <button type="button" style={btnPrimario} onClick={() => { setPendente(null); setErro(""); setOk(""); setForm({ inicial: FORMULARIO_VAZIO, anterior: null }); }}>
                + Registrar diagnóstico ou comorbidade
              </button>
            </div>
          )}
          {form && (
            <Formulario key={form.anterior?.id ?? "novo"} inicial={form.inicial} anterior={form.anterior} ativos={ativosPlanos}
              gravando={gravando} onGravar={onGravarFormulario} onCancelar={() => setForm(null)} />
          )}

          {pendente && (
            <div style={{ ...cartao, borderLeft: `4px solid ${COR_ACAO[pendente.acao]}` }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                {ROTULO_ACAO[pendente.acao]}: {[pendente.r.cidTexto, pendente.r.descricao].filter(Boolean).join(" — ")}
              </div>
              <label htmlFor="dg-motivo-acao" style={lbl}>Observação (opcional — fica no histórico)</label>
              <input id="dg-motivo-acao" value={motivo} onChange={e => setMotivo(e.target.value)} style={inp}
                placeholder={pendente.acao === "descartar" ? "Ex.: RX de tórax sem consolidação" : ""} />
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button type="button" disabled={gravando} onClick={confirmarPendente} style={{ ...btnPrimario, opacity: gravando ? 0.6 : 1 }}>
                  {gravando ? "Gravando…" : ROTULO_GRAVAR[pendente.acao]}
                </button>
                <button type="button" onClick={() => setPendente(null)} style={btn("#94a3b8")}>Cancelar</button>
              </div>
            </div>
          )}

          <div style={cartao}>
            <div style={rotulo}>Lista de problemas ativos</div>
            {lista.ativos.length === 0 && (
              <div style={{ fontSize: 12.5, color: cor.mut }}>Nenhum diagnóstico ou comorbidade registrado para este paciente.</div>
            )}
            {lista.ativos.map(g => (
              <div key={g.chave} style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: cor.txt3, marginTop: 6 }}>{g.rotulo}</div>
                {g.itens.map(r => <Linha key={r.id} r={r} canEdit={canEdit} onAcao={onAcao} />)}
              </div>
            ))}
          </div>

          {lista.encerrados.length > 0 && (
            <details style={cartao}>
              <summary style={{ ...rotulo, cursor: "pointer", margin: 0 }}>Resolvidos e descartados ({lista.encerrados.length})</summary>
              <div style={{ marginTop: 8 }}>
                {lista.encerrados.map(r => <Linha key={r.id} r={r} canEdit={false} onAcao={() => {}} />)}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
