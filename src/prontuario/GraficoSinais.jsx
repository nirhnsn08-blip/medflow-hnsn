// ═══════════════════════════════════════════════════════════
// GRÁFICO DE TENDÊNCIA DOS SINAIS VITAIS — a tela
//
// Só desenha. A regra (período, pontos, buracos, faixas, eixo) está em
// `sinais-grafico.js`, com teste. Fica na seção "Sinais vitais" do
// prontuário da internação, entre a nova aferição e a série — o mesmo
// lugar do Tasy, que põe o gráfico junto da tabela de sinais vitais.
//
// ⚠️ ESTE ARQUIVO É CARREGADO SOB DEMANDA (`lazy` em
// ProntuarioInternado.jsx): é o único que importa o recharts no
// prontuário, e quem abre a prescrição não precisa baixar biblioteca de
// gráfico para isso.
// ═══════════════════════════════════════════════════════════

import { useState } from "react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, ReferenceArea } from "recharts";
import { pontosNews } from "../clinico/prontuario.js";
import { naoDeuParaLer, avisoDeFalha } from "../util/leitura.js";
import {
  PERIODOS, PERIODO_PADRAO, PAINEIS, COR_DO_GRAU,
  janelaDoPeriodo, recortarPeriodo, descricaoDoPeriodo, montarPontos, instanteDaAfericao,
  lacunasDoParametro, seriesVisiveis, painelTemDado, dominioY, faixasNoDominio,
  marcasDoTempo, rotuloDaMarca, dataHoraCurta, dataHoraCompleta,
} from "./sinais-grafico.js";
import { DISPOSITIVOS_O2 } from "./prescricao-grupos.js";

const cor = { borda: "var(--border)", sup: "var(--surface)", txt3: "var(--text-3)", mut: "var(--text-muted)" };
const cartao = { background: cor.sup, border: `1px solid ${cor.borda}`, borderRadius: 10, padding: "14px 16px", marginBottom: 14 };
const rotulo = { fontSize: 11, fontWeight: 700, color: cor.mut, textTransform: "uppercase", letterSpacing: ".07em" };
const ALTURA_PAINEL = 120;

const nomeDoDispositivo = k => (DISPOSITIVOS_O2.find(([chave]) => chave === k) || [null, k])[1];

/**
 * `serie`: as aferições já resolvidas (`serieSinaisVitais`).
 * `ilegivel`: a leitura de `pep_sinais_vitais` falhou. A série chega aqui
 * já transformada, e a marca `FALHA` não sobrevive a `.filter` — por isso
 * quem leu diz, em vez de o gráfico adivinhar.
 * `agora`: só para teste; a tela usa o relógio.
 */
export default function GraficoSinais({ serie = [], ilegivel = false, episodio = null, agora = null }) {
  const [periodo, setPeriodo] = useState(PERIODO_PADRAO);

  // 🔴 "Não li" NUNCA é "não tem": sem esta guarda o gráfico diria
  // "nenhuma aferição nas últimas 72 h" de um paciente aferido de hora em hora.
  if (ilegivel || naoDeuParaLer(serie)) {
    return (
      <div style={{ ...cartao, borderLeft: "4px solid #f43f5e" }}>
        <div style={{ ...rotulo, marginBottom: 6 }}>Gráfico de tendência</div>
        <div role="alert" style={{ fontSize: 12.5, color: "#f43f5e", fontWeight: 600 }}>
          {avisoDeFalha("as aferições de sinais vitais")} O gráfico não é desenhado sem elas.
        </div>
      </div>
    );
  }

  const lista = serie || [];
  const janela = janelaDoPeriodo(periodo, { agora: agora ? new Date(agora) : new Date(), episodio, serie: lista });
  const pontos = montarPontos(recortarPeriodo(lista, janela));
  const instantes = lista.map(instanteDaAfericao).filter(t => t != null);
  const ultima = instantes.length ? Math.max(...instantes) : null;
  const { marcas, passo } = janela ? marcasDoTempo(janela.inicio, janela.fim) : { marcas: [], passo: 1 };
  const algumO2 = pontos.some(p => p.o2);

  let corpo;
  if (!lista.length) {
    corpo = (
      <div style={{ fontSize: 12.5, color: cor.mut }}>
        Nenhuma aferição registrada nesta internação. O gráfico começa na primeira aferição.
      </div>
    );
  } else if (!pontos.length) {
    corpo = (
      <div style={{ fontSize: 12.5, color: cor.mut }}>
        Nenhuma aferição {descricaoDoPeriodo(janela)}.
        {ultima != null && <> A última foi em <strong>{dataHoraCurta(ultima)}</strong> — escolha um período maior para vê-la.</>}
      </div>
    );
  } else {
    corpo = (
      <>
        <div style={{ fontSize: 11.5, color: cor.txt3, marginBottom: 8, display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
          <span>{pontos.length} {pontos.length === 1 ? "aferição" : "aferições"} {descricaoDoPeriodo(janela)}</span>
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
            Fundo = pontos no NEWS:
            {COR_DO_GRAU.map((c, g) => (
              <span key={g} style={{ background: `${c}33`, border: `1px solid ${c}`, borderRadius: 3, padding: "0 5px", fontWeight: 700 }}>{g}</span>
            ))}
          </span>
          {algumO2 && <span><strong>O₂</strong> sobre o ponto = aferição em O₂ suplementar</span>}
        </div>
        {PAINEIS.map(painel => (
          <Painel key={painel.id} painel={painel} pontos={pontos} janela={janela} marcas={marcas} passo={passo} />
        ))}
      </>
    );
  }

  return (
    <div style={cartao}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
        <div style={rotulo}>Gráfico de tendência</div>
        <div role="group" aria-label="Período do gráfico" style={{ display: "flex", gap: 4, marginLeft: "auto" }}>
          {PERIODOS.map(p => {
            const ativo = p.id === (janela?.periodo.id || periodo);
            return (
              <button key={p.id} type="button" aria-pressed={ativo} onClick={() => setPeriodo(p.id)}
                style={{ background: ativo ? "#2dd4bf22" : "transparent", color: ativo ? "#2dd4bf" : cor.txt3,
                         border: `1px solid ${ativo ? "#2dd4bf" : cor.borda}`, borderRadius: 6, padding: "4px 10px",
                         fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>
                {p.rotulo}
              </button>
            );
          })}
        </div>
      </div>
      {corpo}
    </div>
  );
}

function Painel({ painel, pontos, janela, marcas, passo }) {
  const titulo = `${painel.titulo} (${painel.unidade})`;
  if (!painelTemDado(painel, pontos)) {
    return (
      <div data-painel={painel.id} style={{ fontSize: 12, color: cor.mut, padding: "6px 0", borderTop: `1px solid ${cor.borda}` }}>
        <strong style={{ color: cor.txt3 }}>{titulo}</strong> — sem registro {descricaoDoPeriodo(janela)}.
      </div>
    );
  }
  const series = seriesVisiveis(painel, pontos);
  const dominio = dominioY(painel, pontos);
  const faixas = faixasNoDominio(painel.faixas, dominio);
  // O que faltou, dito em texto: a linha interrompida sozinha passa batido.
  const faltas = series
    .map(s => ({ s, l: lacunasDoParametro(pontos, s.chave) }))
    .filter(({ l }) => l.faltando > 0)
    .map(({ s, l }) => `${series.length > 1 ? `${s.rotulo}: ` : ""}sem registro em ${l.faltando} de ${l.total}`);

  return (
    <div data-painel={painel.id} style={{ borderTop: `1px solid ${cor.borda}`, paddingTop: 6 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap", fontSize: 11.5 }}>
        <strong>{titulo}</strong>
        {series.length > 1 && series.map(s => (
          <span key={s.chave} style={{ color: s.cor, fontWeight: 600 }}>{s.tracejada ? "╌" : "—"} {s.rotulo}</span>
        ))}
        {painel.notaFaixa && <span style={{ color: cor.mut }}>({painel.notaFaixa})</span>}
        {faltas.length > 0 && (
          <span style={{ color: cor.mut, marginLeft: "auto" }}>{faltas.join(" · ")} — a linha interrompe</span>
        )}
      </div>
      <ResponsiveContainer width="100%" height={ALTURA_PAINEL}>
        <LineChart data={pontos} syncId="sinais-vitais" syncMethod="value" margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
          {faixas.map((f, i) => (
            <ReferenceArea key={i} y1={f.de} y2={f.ate} fill={COR_DO_GRAU[f.grau]} fillOpacity={0.1} stroke="none" ifOverflow="hidden" />
          ))}
          <XAxis dataKey="t" type="number" scale="time" domain={[janela.inicio, janela.fim]} ticks={marcas}
            tickFormatter={t => rotuloDaMarca(t, passo)} tick={{ fontSize: 10 }} allowDataOverflow />
          <YAxis domain={dominio} allowDataOverflow={false} width={42} tick={{ fontSize: 10 }}
            allowDecimals={painel.faixas === "temp"} />
          <Tooltip content={<BalaoSinais painel={painel} />} />
          {series.map(s => (
            <Line key={s.chave} dataKey={s.chave} name={s.rotulo} type="linear" stroke={s.cor} strokeWidth={2}
              strokeDasharray={s.tracejada ? "5 3" : undefined}
              // 🔴 Desligado de propósito: aferição sem o parâmetro é
              // BURACO. Ligar os vizinhos desenharia um valor que ninguém mediu.
              connectNulls={false}
              dot={painel.marcaO2 ? pontoComO2(s.cor) : { r: 2.5, fill: s.cor }}
              activeDot={{ r: 4 }} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * O ponto da SpO₂: em O₂ suplementar, anel com "O₂" em cima. A mesma SpO₂
 * de 95% em ar ambiente e sob cateter são situações clínicas diferentes —
 * é por isso que o NEWS soma 2 —, e o gráfico não pode desenhá-las iguais.
 */
function pontoComO2(corDaLinha) {
  function Ponto({ cx, cy, payload, index }) {
    if (cx == null || cy == null || payload?.spo2 == null) return <g key={`v-${index}`} />;
    if (!payload.o2) return <circle key={`p-${index}`} className="ponto-ar" cx={cx} cy={cy} r={2.5} fill={corDaLinha} />;
    return (
      <g key={`o-${index}`} className="ponto-o2">
        <circle cx={cx} cy={cy} r={4} fill="var(--surface)" stroke={corDaLinha} strokeWidth={2} />
        <text x={cx} y={cy - 7} textAnchor="middle" fontSize={9} fontWeight={700} fill={corDaLinha}>O₂</text>
      </g>
    );
  }
  return Ponto;
}

/**
 * O balão: hora local, o valor (ou "não aferido" — nunca 0), os pontos do
 * NEWS que ele soma, o O₂ e quem aferiu. Exportado para o teste: o jsdom
 * não passa o mouse sobre SVG.
 */
export function BalaoSinais({ active, payload, painel }) {
  const p = active && payload?.length ? payload[0].payload : null;
  if (!p || !painel) return null;
  const unidade = painel.unidade;
  return (
    <div style={{ background: "var(--surface-3)", border: "1px solid var(--border-2)", borderRadius: 6, padding: "8px 12px", fontSize: 12 }}>
      <div style={{ color: "var(--text-3)", marginBottom: 4, fontFamily: "JetBrains Mono, monospace" }}>{dataHoraCompleta(p.t)}</div>
      {painel.series.filter(s => !s.opcional || p[s.chave] != null).map(s => {
        const v = p[s.chave];
        const pts = s.chave === painel.faixas ? pontosNews(s.chave, v) : null;
        return (
          <div key={s.chave} style={{ color: s.cor }}>
            {s.rotulo}: {v == null
              ? <em style={{ color: "var(--text-muted)" }}>não aferido</em>
              : <strong>{String(v).replace(".", ",")} {unidade}</strong>}
            {pts != null && <span style={{ color: "var(--text-3)" }}> · {pts} {pts === 1 ? "ponto" : "pontos"} no NEWS</span>}
            {s.chave === "news" && v == null && <span style={{ color: "var(--text-muted)" }}> (menos de 3 parâmetros)</span>}
          </div>
        );
      })}
      {p.o2 && (
        <div style={{ color: "#d97706" }}>
          Em O₂ suplementar{p.o2Dispositivo ? ` — ${nomeDoDispositivo(p.o2Dispositivo)}` : ""}{p.o2Fluxo != null ? ` ${String(p.o2Fluxo).replace(".", ",")} L/min` : ""}
        </div>
      )}
      <div style={{ color: "var(--text-3)", marginTop: 4 }}>Aferido por {p.quem || <em>profissional não identificado</em>}</div>
    </div>
  );
}
