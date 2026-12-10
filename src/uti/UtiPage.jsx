// ═══════════════════════════════════════════════════════════
// TERAPIA INTENSIVA — a casca do módulo
//
// Oito abas, em ordem de FREQUÊNCIA DE USO e não de hierarquia clínica:
//
//   1. Mapa            — a tela que fica aberta; dez leitos de uma vez
//   2. Checklist do dia— o que é preenchido todo dia, por todos
//   3. Balanço hídrico — o lançamento mais repetido
//   4. Infusões        — a conta mais repetida
//   5. Ventilação      — por paciente em VM
//   6. Escalas e SOFA  — a visita à beira do leito
//   7. Passagem        — duas ou três vezes por dia
//   8. Indicadores     — uma vez por mês, pela CCIH e pela direção
//   (9. Admissão       — a menos frequente, e por isso a última)
//
// 🔴 O MAPA É A ABA INICIAL de propósito. Quem abre a UTI quer saber "o que
// está pegando fogo agora", não escolher um paciente num combo. As outras
// telas pedem um paciente; o mapa dá a resposta que vem antes da pergunta,
// e os cartões levam direto para a aba certa daquele leito.
// ═══════════════════════════════════════════════════════════

import { useState, Suspense, lazy } from "react";
import { cx, AZUL } from "./estilo.jsx";

const MapaView        = lazy(() => import("./MapaView.jsx"));
const ChecklistView   = lazy(() => import("./ChecklistView.jsx"));
const BalancoView     = lazy(() => import("./BalancoView.jsx"));
const InfusoesView    = lazy(() => import("./InfusoesView.jsx"));
const VentilacaoView  = lazy(() => import("./VentilacaoView.jsx"));
const EscalasView     = lazy(() => import("./EscalasView.jsx"));
const PlantaoView     = lazy(() => import("./PlantaoView.jsx"));
const IndicadoresView = lazy(() => import("./IndicadoresView.jsx"));
const AdmissaoView    = lazy(() => import("./AdmissaoView.jsx"));

const ABAS = [
  { id: "mapa",        label: "Mapa da UTI",     sub: "os 10 leitos de uma vez" },
  { id: "checklist",   label: "Checklist do dia", sub: "dispositivos e bundles" },
  { id: "balanco",     label: "Balanço hídrico",  sub: "turno, 24 h e acumulado" },
  { id: "infusoes",    label: "Infusões",         sub: "dose ⇄ vazão" },
  { id: "ventilacao",  label: "Ventilação",       sub: "mL/kg predito, ΔP, desmame" },
  { id: "escalas",     label: "Escalas e SOFA",   sub: "RASS, CAM-ICU, BPS, MRC" },
  { id: "plantao",     label: "Passagem",         sub: "SBAR já preenchido" },
  { id: "indicadores", label: "Indicadores",      sub: "IN 4/2010 e dias cegos" },
  { id: "admissao",    label: "Admissão e alta",  sub: "peso, altura, SAPS 3" },
];

export default function UtiPage({ sb, currentUser, canEdit }) {
  const [abaId, setAbaId] = useState("mapa");
  // Quando o mapa manda abrir um leito, a aba de destino já recebe o leito.
  const [leitoInicial, setLeitoInicial] = useState(null);

  function abrirLeito(leito, aba = "checklist") {
    setLeitoInicial(leito);
    setAbaId(aba);
  }

  const comuns = { sb, currentUser, canEdit };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <div style={{ marginBottom: 14 }}>
        <h2 style={{ margin: 0, fontSize: 19, display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
          Terapia Intensiva
          <span style={{
            fontSize: 11, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase",
            color: AZUL, border: `1px solid color-mix(in srgb, ${AZUL} 40%, transparent)`,
            background: `color-mix(in srgb, ${AZUL} 12%, transparent)`,
            borderRadius: 999, padding: "2px 9px",
          }}>10 leitos</span>
        </h2>
        <p style={{ color: "var(--text-muted)", fontSize: 12.5, margin: "5px 0 0", lineHeight: 1.5 }}>
          Dia sem registro é <strong>dia cego</strong>, não dia sem dispositivo — e aparece
          nomeado nos Indicadores. Dose de infusão tem a unidade da droga, nunca a escolhida
          por quem digita. Volume corrente é por quilo de peso <strong>predito</strong>.
        </p>
      </div>

      <div style={{ display: "flex", gap: 14, flex: 1, minHeight: 0 }}>
        <nav style={{
          ...cx.card, padding: 8, width: 250, flexShrink: 0, alignSelf: "flex-start",
          maxHeight: "100%", overflowY: "auto", marginBottom: 0,
        }}>
          {ABAS.map(a => {
            const on = a.id === abaId;
            return (
              <button key={a.id} type="button" onClick={() => setAbaId(a.id)} style={{
                display: "block", width: "100%", textAlign: "left",
                border: "1px solid " + (on ? `color-mix(in srgb, ${AZUL} 45%, transparent)` : "transparent"),
                background: on ? `color-mix(in srgb, ${AZUL} 13%, transparent)` : "transparent",
                color: on ? "var(--text)" : "var(--text-2)",
                borderRadius: 9, padding: "8px 10px", marginBottom: 3,
                cursor: "pointer", fontFamily: "inherit",
              }}>
                <div style={{ fontSize: 13, fontWeight: on ? 700 : 500 }}>{a.label}</div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 1 }}>{a.sub}</div>
              </button>
            );
          })}
        </nav>

        <div style={{ flex: 1, minWidth: 0, overflowY: "auto", paddingRight: 2 }}>
          <Suspense fallback={<div style={{ color: "var(--text-muted)", fontSize: 13, padding: 8 }}>Carregando…</div>}>
            {abaId === "mapa"        && <MapaView {...comuns} onAbrirLeito={abrirLeito} />}
            {abaId === "checklist"   && <ChecklistView {...comuns} />}
            {abaId === "balanco"     && <BalancoView {...comuns} leitoInicial={leitoInicial} />}
            {abaId === "infusoes"    && <InfusoesView {...comuns} leitoInicial={leitoInicial} />}
            {abaId === "ventilacao"  && <VentilacaoView {...comuns} leitoInicial={leitoInicial} />}
            {abaId === "escalas"     && <EscalasView {...comuns} leitoInicial={leitoInicial} />}
            {abaId === "plantao"     && <PlantaoView {...comuns} />}
            {abaId === "indicadores" && <IndicadoresView sb={sb} />}
            {abaId === "admissao"    && <AdmissaoView {...comuns} />}
          </Suspense>
        </div>
      </div>
    </div>
  );
}
