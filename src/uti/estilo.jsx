// ═══════════════════════════════════════════════════════════
// UTI — estilo e blocos compartilhados das telas
//
// Mesmas convenções do resto do sistema (var(--surface), var(--border)),
// com um acento próprio para o módulo. A UTI usa AZUL-CIANO: a Maternidade
// já tem o turquesa, e dois módulos com a mesma cor de destaque fazem o
// usuário achar que está na tela errada.
//
// ⚠️ NENHUM VERMELHO DECORATIVO AQUI. Vermelho na UTI significa uma coisa
// só — "age agora" —, e gastá-lo em borda de cartão o torna invisível
// quando importa.
// ═══════════════════════════════════════════════════════════

export const AZUL = "#38bdf8";

export const NIVEL_COR = {
  verde: "#34d399",
  amarelo: "#fbbf24",
  laranja: "#fb923c",
  vermelho: "#f87171",
};

export const cx = {
  card: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 13, padding: "16px 18px", marginBottom: 14 },
  rotulo: { fontSize: 10.5, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--text-muted)" },
  input: { background: "var(--input-bg)", border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", color: "var(--text)", fontSize: 13.5, fontFamily: "inherit" },
  botao: { background: AZUL, color: "#06293b", border: "none", borderRadius: 8, padding: "9px 16px", cursor: "pointer", fontSize: 13, fontWeight: 700, fontFamily: "inherit" },
  botaoVazio: { background: "transparent", color: "var(--text-3)", border: "1px solid var(--border)", borderRadius: 8, padding: "8px 14px", cursor: "pointer", fontSize: 12, fontFamily: "inherit" },
  tabela: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: { textAlign: "left", padding: "8px 10px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--text-muted)", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" },
  td: { padding: "9px 10px", borderBottom: "1px solid var(--border)", verticalAlign: "top" },
};

/**
 * O AVISO DE LEITURA INCOMPLETA.
 *
 * 🔴 Não é enfeite: é o que separa "não há ninguém em ventilação mecânica"
 * de "não consegui ler quem está em ventilação mecânica". As duas davam
 * tela vazia, e tela vazia parece notícia boa.
 */
export function Falha({ quando, oQue, children }) {
  if (!quando) return children ?? null;
  return (
    <>
      <div style={{
        ...cx.card, marginBottom: 12,
        borderColor: "color-mix(in srgb, #f87171 45%, var(--border))",
        background: "color-mix(in srgb, #f87171 8%, var(--surface))",
      }}>
        <div style={{ ...cx.rotulo, color: NIVEL_COR.vermelho }}>Leitura incompleta</div>
        <div style={{ fontSize: 13, marginTop: 5, lineHeight: 1.5 }}>
          Não foi possível ler {oQue}. <strong>O que aparece abaixo pode não ser tudo.</strong>{" "}
          Recarregue antes de decidir por esta tela — na UTI, um número que não deu para ler
          nunca é zero.
        </div>
      </div>
      {children ?? null}
    </>
  );
}

/**
 * Um número com o seu rótulo. `valor` null sai como "—" e a tela mostra o
 * motivo embaixo, em vez de 0.
 */
export function Metrica({ label, valor, sub, cor, largura = 150 }) {
  return (
    <div style={{ ...cx.card, marginBottom: 0, flex: `1 1 ${largura}px`, minWidth: largura - 20 }}>
      <div style={cx.rotulo}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 800, marginTop: 6, color: cor || (valor == null ? "var(--text-muted)" : "var(--text)") }}>
        {valor == null ? "—" : valor}
      </div>
      {sub && <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3, lineHeight: 1.4 }}>{sub}</div>}
    </div>
  );
}

/** Etiqueta pequena e colorida — dispositivo, nível de escala, classificação. */
export function Tag({ children, cor, titulo, forte = false }) {
  const c = NIVEL_COR[cor] || cor || "var(--text-3)";
  return (
    <span title={titulo} style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      fontSize: 10.5, fontWeight: 700, letterSpacing: ".02em",
      padding: "2.5px 7px", borderRadius: 6, whiteSpace: "nowrap",
      background: forte ? c : `color-mix(in srgb, ${c} 16%, transparent)`,
      color: forte ? "#06293b" : c,
      border: `1px solid color-mix(in srgb, ${c} 40%, transparent)`,
    }}>{children}</span>
  );
}

/**
 * O "não medido" explicado.
 *
 * ⚠️ Sempre que um valor sair vazio, esta linha diz POR QUÊ. Vazio sem
 * motivo é indistinguível de defeito, e o usuário aprende a ignorar.
 */
export function PorQueVazio({ texto }) {
  if (!texto) return null;
  return (
    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4, lineHeight: 1.45, fontStyle: "italic" }}>
      {texto}
    </div>
  );
}

/** Caixa de aviso neutra, para explicar uma regra na própria tela. */
export function Nota({ children, cor = AZUL }) {
  return (
    <div style={{
      border: `1px solid color-mix(in srgb, ${cor} 35%, var(--border))`,
      background: `color-mix(in srgb, ${cor} 7%, transparent)`,
      borderRadius: 10, padding: "10px 13px", fontSize: 12.5, lineHeight: 1.55,
      color: "var(--text-2)", marginBottom: 12,
    }}>{children}</div>
  );
}

export const fmtMl = v => (v == null ? "—" : `${v > 0 ? "+" : ""}${Math.round(v).toLocaleString("pt-BR")} mL`);
export const fmtNum = (v, casas = 0) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }));
export const fmtPct = v => (v == null ? "—" : `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
export const horaDe = iso => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};
export const dataHoraDe = iso => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};
