// ═══════════════════════════════════════════════════════════
// PROTÓTIPO — barra do paciente e lista lateral do prontuário
//
// As regras (grupos, contagem, texto da alergia) estão em
// `layout-lateral.js`, que é puro e testado. Aqui é só desenho.
// ═══════════════════════════════════════════════════════════

import { gruposDoProntuario, textoDaAlergia, LAYOUTS } from "./layout-lateral.js";

const cor = { borda: "var(--border)", sup: "var(--surface)", txt3: "var(--text-3)", mut: "var(--text-muted)" };
const TONS = {
  alerta: { fg: "#f43f5e", bg: "#f43f5e1f", bd: "#f43f5e66" },
  atencao: { fg: "#d97706", bg: "#d977061a", bd: "#d9770666" },
  ok: { fg: "#34d399", bg: "#34d39914", bd: "#34d39955" },
  neutro: { fg: "var(--text-3)", bg: "transparent", bd: "var(--border)" },
};
const tomDoNews = n => (n?.nivel === "alto" ? "alerta" : n?.nivel === "medio" ? "atencao" : "ok");

function Selo({ tom = "neutro", children, title }) {
  const t = TONS[tom];
  return (
    <span title={title} style={{ background: t.bg, color: t.fg, border: `1px solid ${t.bd}`, borderRadius: 999,
                                 padding: "3px 10px", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>
      {children}
    </span>
  );
}

/**
 * A barra do paciente: uma faixa só, fixa no topo enquanto o prontuário rola.
 *
 * 🔴 A ALERGIA FICA SEMPRE À VISTA. É a razão de a barra ser fixa: quem
 * prescreve na aba de baixo não pode depender de ter rolado até o topo.
 */
/*
 * ⚠️ `iniciais` vem de `comoExibir(paciente)`, a MESMA regra do Paciente 360
 * e do Atendimento. A cópia gravada no episódio (`ep.iniciais`) só entra
 * quando não há cadastro: usá-la sempre fazia a barra dizer "L.N." logo
 * abaixo de um cabeçalho que dizia "M.P.R." — o mesmo paciente com dois
 * rótulos na mesma tela (ver `conferirIniciais` em pacientes/identidade.js).
 */
export function BarraDoPaciente({ ep, iniciais, idade, dias, alergia, news, reconciliacaoPendente }) {
  const a = textoDaAlergia(alergia);
  const local = [ep.leito && `leito ${ep.leito}`, ep.setor].filter(Boolean).join(" · ");
  const clinico = [ep.cid_principal && `CID ${ep.cid_principal}`, ep.motivo_internacao].filter(Boolean).join(" · ");
  return (
    <div role="region" aria-label="Identificação do paciente"
      style={{ position: "sticky", top: 0, zIndex: 5, background: cor.sup, border: `1px solid ${cor.borda}`,
               borderRadius: 10, padding: "10px 14px", marginBottom: 14, display: "flex", alignItems: "center",
               gap: 12, flexWrap: "wrap", boxShadow: "0 2px 8px #0003" }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>
          {iniciais || "—"}
          <span style={{ fontSize: 12.5, fontWeight: 600, color: cor.txt3 }}>
            {" "}· prontuário {ep.prontuario}{idade != null ? ` · ${idade} anos` : ""}
          </span>
        </div>
        <div style={{ fontSize: 12, color: cor.txt3 }}>
          {[local, dias != null && `${dias} dia(s) de internação`, clinico].filter(Boolean).join(" · ")}
        </div>
      </div>
      <div style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
        <Selo tom={a.tom}>{a.tom === "alerta" ? "⚠ " : ""}{a.texto}</Selo>
        {news && <Selo tom={tomDoNews(news)} title={`Calculado com ${news.parametros} parâmetros da última aferição`}>NEWS {news.score}</Selo>}
        {reconciliacaoPendente > 0 && <Selo tom="alerta">Reconciliação: {reconciliacaoPendente} pendente(s)</Selo>}
      </div>
    </div>
  );
}

/** A lista lateral de itens do prontuário. */
export function NavLateral({ aba, onAba, contagens, pendencias }) {
  return (
    <nav aria-label="Itens do prontuário"
      style={{ width: 220, flexShrink: 0, position: "sticky", top: 74, alignSelf: "flex-start",
               background: cor.sup, border: `1px solid ${cor.borda}`, borderRadius: 10, padding: "8px 6px" }}>
      {gruposDoProntuario({ contagens, pendencias }).map((g, gi) => (
        <div key={gi} style={{ marginTop: gi ? 8 : 0 }}>
          {g.titulo && (
            <div style={{ fontSize: 10.5, fontWeight: 700, color: cor.mut, textTransform: "uppercase",
                          letterSpacing: ".07em", padding: "6px 10px 4px" }}>{g.titulo}</div>
          )}
          {g.itens.map(it => {
            const ativo = aba === it.chave;
            return (
              <button key={it.chave} type="button" disabled={it.planejado} onClick={() => onAba(it.chave)}
                title={it.planejado ? `Ainda não existe: ${it.nota}` : undefined}
                aria-current={ativo ? "page" : undefined}
                style={{ display: "flex", width: "100%", alignItems: "center", gap: 6, textAlign: "left",
                         background: ativo ? "var(--bg-2)" : "transparent", color: it.planejado ? cor.mut : ativo ? "var(--text)" : cor.txt3,
                         border: "none", borderLeft: `3px solid ${ativo ? "var(--accent, #2dd4bf)" : "transparent"}`,
                         borderRadius: 6, padding: "7px 10px", fontSize: 12.5, fontWeight: ativo ? 700 : 600,
                         cursor: it.planejado ? "not-allowed" : "pointer", opacity: it.planejado ? 0.55 : 1 }}>
                <span style={{ flex: 1 }}>{it.rotulo}</span>
                {it.pendente > 0 && <span style={{ color: "#f43f5e", fontWeight: 800 }}>{it.pendente}!</span>}
                {it.contagem != null && it.pendente === 0 && <span style={{ color: cor.mut, fontSize: 11.5 }}>{it.contagem}</span>}
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/** A chave que liga e desliga o protótipo. Diz o que é, para ninguém achar que é definitivo. */
export function ChaveDeLayout({ layout, onTrocar }) {
  const lateral = layout === LAYOUTS.LATERAL;
  return (
    <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
      <button type="button" onClick={() => onTrocar(lateral ? LAYOUTS.ABAS : LAYOUTS.LATERAL)}
        style={{ background: "transparent", border: `1px dashed ${cor.borda}`, borderRadius: 6, color: cor.txt3,
                 padding: "5px 10px", fontSize: 11.5, fontWeight: 600, cursor: "pointer" }}>
        {lateral ? "Voltar ao layout de abas" : "Ver layout novo (protótipo)"}
      </button>
    </div>
  );
}
