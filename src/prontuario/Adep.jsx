// ═══════════════════════════════════════════════════════════
// ADEP — a grade de 24 h, no vocabulário do Tasy
//
// As regras estão em `adep.js` (puro, testado). Aqui é desenho e o clique
// que registra a administração de UMA dose — com o elo para ela.
// ═══════════════════════════════════════════════════════════

import { useState } from "react";
import { gradeAdep, podeAdministrarDaGrade, administracaoDaDose } from "./adep.js";
import { registrarAdministracao } from "./dados.js";
import { fmtDataBR } from "../util/datas.js";
import { resumoDoItem } from "./prescricao-grupos.js";

const cor = { borda: "var(--border)", sup: "var(--surface)", txt3: "var(--text-3)", mut: "var(--text-muted)" };
const cartao = { background: cor.sup, border: `1px solid ${cor.borda}`, borderRadius: 10, padding: "14px 16px", marginBottom: 14 };
const hora = d => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Cor, símbolo e frase de cada estado — a legenda e a célula usam os mesmos. */
export const ESTADOS = {
  administrada:           { c: "#34d399", s: "✓",  t: "administrada no horário" },
  administrada_com_atraso:{ c: "#d97706", s: "✓⏱", t: "administrada com atraso" },
  administrada_adiantada: { c: "#d97706", s: "✓⇡", t: "administrada adiantada (mais de 1 h antes)" },
  atrasada:               { c: "#f43f5e", s: "⚠",  t: "atrasada — ainda não administrada" },
  pendente:               { c: null,      s: "",   t: "pendente" },
  nao_administrada:       { c: "#a78bfa", s: "✕",  t: "não administrada" },
  desconhecido:           { c: null,      s: "?",  t: "não sei se foi administrada" },
};

const ORIGENS = {
  aprazado:     { c: "#34d399", t: "APRAZADO", dica: "Horários combinados pela enfermagem." },
  sugerido:     { c: "var(--text-muted)", t: "horário sugerido", dica: "Derivado da frequência, a partir das 06h. Ninguém aprazou ainda." },
  indisponivel: { c: "#f43f5e", t: "aprazamento não lido", dica: "Não foi possível ler o aprazamento. Os horários são derivados e pode haver plano que a grade não mostra." },
  sos:          { c: "#d97706", t: "SE NECESSÁRIO", dica: "Sem horário fixo. Cada administração aparece na hora em que foi feita." },
  continuo:     { c: "#38bdf8", t: "CONTÍNUO", dica: "Corre sem parar (soro de manutenção, O₂). Sem horário de dose; o que foi registrado aparece na hora em que aconteceu." },
};

function Chip({ estado, texto, titulo, onClick }) {
  const e = ESTADOS[estado] || ESTADOS.pendente;
  const estilo = {
    display: "block", width: "100%", boxSizing: "border-box", margin: "1px 0",
    fontSize: 10.5, fontWeight: 700, fontFamily: "JetBrains Mono, monospace", whiteSpace: "nowrap",
    padding: "2px 3px", borderRadius: 5, textAlign: "center",
    background: e.c ? e.c + "22" : "var(--bg-2)", border: `1px ${estado === "desconhecido" ? "dashed" : "solid"} ${e.c ? e.c + "66" : cor.borda}`,
    color: e.c || cor.txt3, cursor: onClick ? "pointer" : "default",
  };
  return onClick
    ? <button type="button" title={titulo} onClick={onClick} style={estilo}>{texto}</button>
    : <span title={titulo} style={estilo}>{texto}</span>;
}

export default function Adep({ itens, presc, aprazamentos, adms, ep, canEdit, sb, user, onOk, agora = new Date() }) {
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState("");

  if (!presc) return <div style={{ ...cartao, fontSize: 12.5, color: cor.mut }}>Nenhuma prescrição assinada para esta internação — a ADEP nasce da prescrição liberada.</div>;

  const g = gradeAdep({ itens, aprazamentos, administracoes: adms, inicioPrescricao: presc.inicio_em, agora });

  async function administrar(linha, dose) {
    const quando = hora(dose.horario);
    if (!confirm(`Registrar a administração de "${linha.item.descricao}" — dose das ${quando} — agora?`)) return;
    setGravando(true); setErro("");
    const r = await registrarAdministracao(sb, ep, administracaoDaDose(linha.item, dose), user);
    setGravando(false);
    // Sem a linha de volta, não se sabe se gravou. Dizer "feito" aqui faria
    // a próxima pessoa não administrar uma dose que ninguém deu.
    if (!Array.isArray(r) || !r.length) {
      setErro(`Não consegui confirmar o registro da dose das ${quando} de ${linha.item.descricao}. Recarregue a grade e confira antes de registrar de novo.`);
      return;
    }
    onOk();
  }

  const larguraHora = 46;
  return (
    <div>
      <div style={{ ...cartao, display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 13.5 }}>ADEP — dia de enfermagem</strong>
        <span style={{ fontSize: 12, color: cor.txt3 }}>
          {fmtDataBR(g.inicio.toISOString())} 07h → {fmtDataBR(g.fim.toISOString())} 07h · prescrição de {fmtDataBR(presc.data_referencia)}
        </span>
        {!g.admsIlegiveis && (
          <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 700, display: "flex", gap: 10 }}>
            {g.resumo.atrasadas > 0 && <span style={{ color: "#f43f5e" }}>{g.resumo.atrasadas} atrasada(s)</span>}
            <span style={{ color: cor.txt3 }}>{g.resumo.pendentes} pendente(s)</span>
            <span style={{ color: "#34d399" }}>{g.resumo.administradas} administrada(s)</span>
          </span>
        )}
      </div>

      {g.admsIlegiveis && (
        <div role="alert" style={{ ...cartao, borderLeft: "4px solid #f43f5e", fontSize: 12.5, color: "#f43f5e", fontWeight: 600, lineHeight: 1.5 }}>
          Não consegui ler as administrações deste paciente. A grade mostra os horários previstos, mas NÃO sabe quais
          doses já foram dadas — por isso não deixa registrar daqui. Recarregue antes de administrar.
        </div>
      )}
      {erro && <div role="alert" style={{ ...cartao, fontSize: 12.5, color: "#f43f5e", fontWeight: 600 }}>{erro}</div>}

      <div style={{ ...cartao, padding: 0, overflowX: "auto" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, fontSize: 12, minWidth: 220 + 24 * larguraHora }}>
          <thead>
            <tr>
              <th style={{ position: "sticky", left: 0, zIndex: 2, background: cor.sup, textAlign: "left", padding: "8px 10px",
                           borderBottom: `1px solid ${cor.borda}`, borderRight: `1px solid ${cor.borda}`, minWidth: 200, fontSize: 11, color: cor.mut }}>
                Item
              </th>
              {g.colunas.map((c, k) => (
                <th key={k} aria-current={k === g.colunaAgora ? "time" : undefined}
                  style={{ width: larguraHora, minWidth: larguraHora, padding: "8px 0", fontSize: 11, fontFamily: "JetBrains Mono, monospace",
                           borderBottom: `1px solid ${cor.borda}`, color: k === g.colunaAgora ? "var(--accent, #2dd4bf)" : cor.mut,
                           background: k === g.colunaAgora ? "#2dd4bf14" : undefined }}>
                  {String(c.getHours()).padStart(2, "0")}h
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {g.linhas.length === 0 && (
              <tr><td colSpan={25} style={{ padding: 14, color: cor.mut }}>A prescrição vigente não tem itens ativos.</td></tr>
            )}
            {g.linhas.map(linha => {
              const o = ORIGENS[linha.origem];
              return (
                <tr key={linha.item.id}>
                  <td style={{ position: "sticky", left: 0, zIndex: 1, background: cor.sup, padding: "8px 10px", verticalAlign: "top",
                               borderBottom: `1px solid ${cor.borda}`, borderRight: `1px solid ${cor.borda}` }}>
                    <div style={{ fontWeight: 700 }}>{linha.item.descricao}</div>
                    <div style={{ fontSize: 11, color: cor.txt3 }}>{resumoDoItem(linha.item)}</div>
                    {o && <div title={o.dica} style={{ fontSize: 9.5, fontWeight: 800, color: o.c, marginTop: 2 }}>{o.t}</div>}
                  </td>
                  {g.colunas.map((_, k) => {
                    const ds = linha.doses.filter(d => d.coluna === k);
                    const ex = linha.extras.filter(e => e.coluna === k);
                    return (
                      <td key={k} style={{ padding: "4px 2px", verticalAlign: "top", borderBottom: `1px solid ${cor.borda}`,
                                           background: k === g.colunaAgora ? "#2dd4bf0d" : undefined }}>
                        {ds.map((d, i) => {
                          const e = ESTADOS[d.estado] || ESTADOS.pendente;
                          const pode = canEdit && !gravando && podeAdministrarDaGrade(g, d);
                          const titulo = [
                            `${hora(d.horario)} — ${e.t}`,
                            d.administradoEm && `registrada às ${hora(d.administradoEm)}`,
                            d.status && d.estado === "nao_administrada" && `${d.status}${d.motivo ? `: ${d.motivo}` : ""}`,
                            pode && "clique para registrar a administração desta dose",
                            canEdit && !podeAdministrarDaGrade(g, d) && d.estado === "pendente" && !g.admsIlegiveis && "o registro abre 4 h antes do horário",
                          ].filter(Boolean).join("\n");
                          return <Chip key={i} estado={d.estado} titulo={titulo}
                            texto={`${hora(d.horario)}${e.s ? " " + e.s : ""}`}
                            onClick={pode ? () => administrar(linha, d) : undefined} />;
                        })}
                        {ex.map((x, i) => (
                          <Chip key={`x${i}`} estado={x.estado}
                            titulo={`${linha.origem === "sos" ? "SOS" : "dose fora do horário previsto"} — ${x.estado === "administrada" ? "administrada" : `${x.status}${x.motivo ? `: ${x.motivo}` : ""}`} às ${hora(x.administradoEm)}`}
                            texto={`${linha.origem === "sos" ? "SOS" : "+"} ${hora(x.administradoEm)}`} />
                        ))}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11, color: cor.txt3 }}>
        {Object.entries(ESTADOS).filter(([k]) => k !== "desconhecido" || g.admsIlegiveis).map(([k, e]) => (
          <span key={k}><span style={{ color: e.c || cor.txt3, fontWeight: 800 }}>{e.s || "•"}</span> {e.t}</span>
        ))}
        <span><b>+</b> dose fora do horário previsto</span>
        <span>Itens suspensos não aparecem. Aprazar e suspender continuam na Prescrição.</span>
      </div>
    </div>
  );
}
