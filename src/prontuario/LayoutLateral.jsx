// ═══════════════════════════════════════════════════════════
// Barra do paciente e lista lateral do prontuário
//
// As regras (grupos, contagem, texto da alergia) estão em
// `layout-lateral.js`, que é puro e testado. Aqui é só desenho.
// ═══════════════════════════════════════════════════════════

import { useLayoutEffect, useRef } from "react";
import { gruposDoProntuario, textoDaAlergia } from "./layout-lateral.js";

/**
 * A altura da barra, para quem fica preso logo abaixo dela.
 *
 * 🔴 NÃO É NÚMERO FIXO. A barra quebra em duas ou três linhas quando a tela
 * estreita (os selos descem); com 74 px fixos, a 770 px de largura ela
 * tinha 106 px e cobria o topo da lista lateral. A barra se mede e publica
 * a altura numa variável CSS no elemento pai — a lista, que está dentro
 * dele, herda a variável.
 */
export const VAR_ALTURA_BARRA = "--altura-barra-paciente";
/** Respiro entre a barra e o que fica preso embaixo (o `marginBottom` dela). */
const RESPIRO = 14;
/** A altura da barra numa linha só — usada até a primeira medição. */
const ALTURA_DE_UMA_LINHA = 60;
export const TOPO_ABAIXO_DA_BARRA = `calc(var(${VAR_ALTURA_BARRA}, ${ALTURA_DE_UMA_LINHA}px) + ${RESPIRO}px)`;

function usePublicarAltura(ref) {
  useLayoutEffect(() => {
    const el = ref.current;
    const pai = el?.parentElement;
    if (!pai) return undefined;
    const publicar = () => pai.style.setProperty(VAR_ALTURA_BARRA, `${el.offsetHeight}px`);
    publicar();
    // Sem ResizeObserver (navegador antigo, jsdom), fica a medição inicial.
    if (typeof ResizeObserver !== "function") return () => pai.style.removeProperty(VAR_ALTURA_BARRA);
    const ro = new ResizeObserver(publicar);
    ro.observe(el);
    return () => { ro.disconnect(); pai.style.removeProperty(VAR_ALTURA_BARRA); };
  }, [ref]);
}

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
 * A barra do paciente: uma faixa só, fixa no topo enquanto a tela rola.
 *
 * 🔴 A ALERGIA FICA SEMPRE À VISTA. É a razão de a barra ser fixa: quem
 * prescreve lá embaixo não pode depender de ter rolado até o topo.
 *
 * ⚠️ UMA BARRA POR TELA. O Paciente 360 desenha a dele e o prontuário da
 * internação, aberto dentro dele, NÃO desenha outra: manda o NEWS, a
 * reconciliação e o CID para a de cima (`onContexto`). Duas barras eram
 * a alergia repetida que a auditoria de 03/12/2026 achou.
 *
 * Props, todas opcionais menos `prontuario`:
 *   iniciais — de `comoExibir(paciente)`, a MESMA regra do Paciente 360 e do
 *              Atendimento (a cópia gravada no episódio só quando não há
 *              cadastro: ver `conferirIniciais` em pacientes/identidade.js);
 *   perfil   — "30 anos · Masculino", já montado por quem sabe a idade;
 *   local    — a linha de `linhaDoLocal`.
 */
export function BarraDoPaciente({ iniciais, prontuario, perfil, local, alergia, news, reconciliacaoPendente }) {
  const a = textoDaAlergia(alergia);
  const ref = useRef(null);
  usePublicarAltura(ref);
  return (
    <div ref={ref} role="region" aria-label="Identificação do paciente"
      style={{ position: "sticky", top: 0, zIndex: 5, background: cor.sup, border: `1px solid ${cor.borda}`,
               borderRadius: 10, padding: "10px 14px", marginBottom: RESPIRO, display: "flex", alignItems: "center",
               gap: 12, flexWrap: "wrap",
               // A área que rola tem respiro no topo, e o que passa por baixo
               // da barra aparecia nessa faixa, acima dela. A sombra sólida
               // da cor do fundo, deslocada para cima, cobre a faixa.
               boxShadow: "0 -40px 0 var(--bg), 0 2px 8px #0003" }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>
          {iniciais || "—"}
          <span style={{ fontSize: 12.5, fontWeight: 600, color: cor.txt3 }}>
            {" "}· prontuário {prontuario}{perfil ? ` · ${perfil}` : ""}
          </span>
        </div>
        {local && <div style={{ fontSize: 12, color: cor.txt3 }}>{local}</div>}
      </div>
      <div style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
        <Selo tom={a.tom} title={a.detalhe}>{a.tom === "alerta" ? "⚠ " : ""}{a.texto}</Selo>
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
      style={{ width: 220, flexShrink: 0, position: "sticky", top: TOPO_ABAIXO_DA_BARRA, alignSelf: "flex-start",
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
              <button key={it.chave} type="button" onClick={() => onAba(it.chave)}
                aria-current={ativo ? "page" : undefined}
                style={{ display: "flex", width: "100%", alignItems: "center", gap: 6, textAlign: "left",
                         background: ativo ? "var(--bg-2)" : "transparent", color: ativo ? "var(--text)" : cor.txt3,
                         border: "none", borderLeft: `3px solid ${ativo ? "var(--accent, #2dd4bf)" : "transparent"}`,
                         borderRadius: 6, padding: "7px 10px", fontSize: 12.5, fontWeight: ativo ? 700 : 600,
                         cursor: "pointer" }}>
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
