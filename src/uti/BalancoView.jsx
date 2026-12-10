// ═══════════════════════════════════════════════════════════
// BALANÇO HÍDRICO — a tela mais usada de uma UTI
//
// Três contas na mesma tela, porque são três perguntas diferentes:
//
//   · O TURNO  — "o que eu entrego na passagem de plantão?"
//   · AS 24 h  — "como foi o dia?"
//   · 🔴 O ACUMULADO — "quanto de líquido este paciente já retém?"
//
// O terceiro é o que mata e é o que nenhum sistema mostra. +800 mL por dia
// é aceitável em qualquer dia isolado; seis dias assim são +4,8 L, e
// hiper-hidratação em paciente séptico tem mortalidade associada. Nenhum
// dia individual mostra isso — só a soma corrente.
//
// ── O QUE ESTA TELA FAZ E A PLANILHA NÃO ────────────────────
//
// · Lançamento ITEMIZADO por via, então "−1.250 mL" responde a pergunta
//   "quanto disso é diurese e quanto é dreno?" sem abrir o papel.
// · TURNO EM BRANCO APARECE. Omiti-lo esconderia justamente o que precisa
//   ser dito na passagem.
// · A perda insensível vem marcada como ESTIMATIVA e tem uma calculadora
//   do lado (0,5 mL/kg/h, +10% por grau acima de 37 °C), para ninguém
//   defender conduta com a casa decimal de um chute.
// · A diurese sai em mL/kg/h, porque 1.200 mL em 24 h é bom num paciente
//   de 50 kg e é oligúria num de 110 kg.
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useCallback, useMemo } from "react";
import { carregarMapa, carregarBalanco, lancarBalanco } from "./dados.js";
import {
  VIAS, VIAS_ENTRADA, VIAS_SAIDA, TURNOS, de24h, acumulado,
  diureseHoraria, insensivelEstimada, turnoDe,
} from "./balanco.js";
import { todayStr } from "../util/datas.js";
import { cx, AZUL, NIVEL_COR, Falha, Metrica, Tag, Nota, fmtMl, fmtNum, horaDe } from "./estilo.jsx";

export default function BalancoView({ sb, currentUser, canEdit, leitoInicial }) {
  const [mapa, setMapa] = useState({ leitos: [], incompleto: false });
  const [sel, setSel] = useState(leitoInicial?.admissao?.id ?? null);
  const [bal, setBal] = useState({ lancamentos: [], diasJanela: [], incompleto: false, substituidos: 0 });
  const [carregando, setCarregando] = useState(true);
  const hoje = todayStr();

  // Formulário de lançamento
  const [sentido, setSentido] = useState("entrada");
  const [via, setVia] = useState("soro");
  const [sitio, setSitio] = useState("");
  const [volume, setVolume] = useState("");
  const [momento, setMomento] = useState("");
  const [erro, setErro] = useState(null);
  const [gravando, setGravando] = useState(false);

  const carregarTudo = useCallback(async () => {
    setCarregando(true);
    const m = await carregarMapa(sb).catch(() => ({ leitos: [], incompleto: true }));
    setMapa(m);
    const comAdm = m.leitos.filter(l => l.admissao);
    const alvo = sel ?? comAdm[0]?.admissao?.id ?? null;
    if (alvo !== sel) setSel(alvo);
    if (alvo != null) {
      const b = await carregarBalanco(sb, alvo, { dias: 7, hoje }).catch(() => ({ lancamentos: [], diasJanela: [], incompleto: true }));
      setBal(b);
    }
    setCarregando(false);
  }, [sb, sel, hoje]);
  useEffect(() => { carregarTudo(); }, [carregarTudo]);

  const leito = mapa.leitos.find(l => l.admissao?.id === sel) || null;
  const adm = leito?.admissao || null;
  const peso = adm?.peso_kg ?? null;

  const dia = useMemo(() => de24h(bal.lancamentos, hoje), [bal.lancamentos, hoje]);
  const acum = useMemo(() => acumulado(bal.lancamentos, bal.diasJanela), [bal.lancamentos, bal.diasJanela]);
  const diureseHoje = dia.porVia?.diurese ?? null;
  const diurese = useMemo(() => diureseHoraria(diureseHoje, peso), [diureseHoje, peso]);
  const insensivel = useMemo(() => insensivelEstimada(peso, 24, null), [peso]);

  const vias = sentido === "entrada" ? VIAS_ENTRADA : VIAS_SAIDA;
  const viaAtual = VIAS[via];

  async function gravar() {
    setErro(null);
    if (!adm) { setErro("Escolha o paciente."); return; }
    setGravando(true);
    const r = await lancarBalanco(sb, {
      admissao_id: adm.id, prontuario: adm.prontuario,
      sentido, via, sitio: sitio || null, volume_ml: volume,
      estimado: viaAtual?.estimada === true,
      momento: momento ? new Date(momento).toISOString() : undefined,
    }, currentUser);
    setGravando(false);
    if (!r.ok) { setErro(r.motivo); return; }
    setVolume(""); setSitio(""); setMomento("");
    const b = await carregarBalanco(sb, adm.id, { dias: 7, hoje }).catch(() => bal);
    setBal(b);
  }

  const comAdmissao = mapa.leitos.filter(l => l.admissao);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 240px" }}>
          <span style={cx.rotulo}>Paciente</span>
          <select value={sel ?? ""} onChange={e => setSel(e.target.value ? Number(e.target.value) : null)} style={cx.input}>
            <option value="">— escolha —</option>
            {comAdmissao.map(l => (
              <option key={l.admissao.id} value={l.admissao.id}>
                {l.leito} · {l.iniciais || "??"} · {l.prontuario}
              </option>
            ))}
          </select>
        </label>
        <button onClick={carregarTudo} disabled={carregando} style={cx.botaoVazio}>
          {carregando ? "Atualizando…" : "Atualizar"}
        </button>
      </div>

      <Falha quando={mapa.incompleto || bal.incompleto} oQue="parte dos leitos ou dos lançamentos do balanço" />

      {!adm ? (
        <Nota>Escolha um paciente com admissão aberta na UTI para ver e lançar o balanço.</Nota>
      ) : (
        <>
          {/* 🔴 SEM PESO, A METADE DAS CONTAS NÃO EXISTE */}
          {peso == null && (
            <Nota cor={NIVEL_COR.laranja}>
              <strong>Este paciente não tem peso registrado na admissão.</strong> O balanço em
              mililitros continua funcionando, mas a <em>diurese em mL/kg/h</em> e a{" "}
              <em>perda insensível estimada</em> não existem sem peso — e é a diurese por quilo
              que fala de rim, não o volume absoluto. Registre o peso na aba <em>Admissão</em>.
            </Nota>
          )}

          {/* As três contas */}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
            <Metrica label="Balanço de hoje" valor={dia.balanco == null ? null : fmtMl(dia.balanco)}
                     cor={dia.balanco == null ? undefined : dia.balanco > 1000 ? NIVEL_COR.laranja : dia.balanco < -1000 ? NIVEL_COR.amarelo : NIVEL_COR.verde}
                     sub={dia.balanco == null ? "nenhum lançamento hoje — e isso não é balanço zero"
                       : `entradas ${fmtNum(dia.entradas)} · saídas ${fmtNum(dia.saidas)} mL`} largura={170} />
            <Metrica label="Acumulado (7 dias)" valor={acum.total == null ? null : fmtMl(acum.total)}
                     cor={acum.total == null ? undefined : acum.total > 3000 ? NIVEL_COR.vermelho : acum.total > 1500 ? NIVEL_COR.laranja : NIVEL_COR.verde}
                     sub={acum.total == null ? "sem lançamento na janela"
                       : `${acum.diasComDado} de ${acum.diasPedidos} dias com dado${acum.turnosFurados ? ` · ${acum.turnosFurados} turno(s) em branco` : ""}`}
                     largura={180} />
            <Metrica label="Diurese" valor={diurese.valor == null ? null : `${fmtNum(diurese.valor, 2)} mL/kg/h`}
                     cor={diurese.nivel ? NIVEL_COR[diurese.nivel] : undefined}
                     sub={diurese.valor == null ? diurese.porQue : `${diurese.classificacao} · ${diurese.porQue}`}
                     largura={180} />
            <Metrica label="Perda insensível" valor={insensivel.valor == null ? null : `≈ ${fmtNum(insensivel.valor)} mL`}
                     sub={insensivel.porQue} largura={190} />
          </div>

          {/* Turnos de hoje — o que fecha o plantão */}
          <div style={cx.card}>
            <div style={{ ...cx.rotulo, marginBottom: 8 }}>Hoje, por turno — o que cada plantão entrega</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {dia.turnos.map(t => (
                <div key={t.chave} style={{
                  flex: "1 1 170px", minWidth: 160, border: "1px solid var(--border)", borderRadius: 10,
                  padding: "10px 12px",
                  background: t.vazio ? `color-mix(in srgb, ${NIVEL_COR.amarelo} 7%, transparent)` : "transparent",
                  borderColor: t.vazio ? `color-mix(in srgb, ${NIVEL_COR.amarelo} 40%, var(--border))` : "var(--border)",
                }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                    <strong style={{ fontSize: 12.5 }}>{t.rotulo}</strong>
                    <span style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                      {String(t.de).padStart(2, "0")}h–{String(t.ate).padStart(2, "0")}h
                    </span>
                  </div>
                  {t.vazio ? (
                    <div style={{ fontSize: 11.5, color: NIVEL_COR.amarelo, marginTop: 5, lineHeight: 1.45 }}>
                      Nenhum lançamento. <strong>Não é balanço zero</strong> — é turno em branco.
                    </div>
                  ) : (
                    <>
                      <div style={{ fontSize: 19, fontWeight: 800, marginTop: 4 }}>{fmtMl(t.balanco)}</div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                        ↑ {fmtNum(t.entradas)} · ↓ {fmtNum(t.saidas)} mL
                        {t.estimado > 0 && <> · {fmtNum(t.estimado)} estimado</>}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
            {/* O turno da noite atravessa a meia-noite: o lançamento das 02h
                pertence ao plantão de ontem, e a tela diz isso. */}
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 10, lineHeight: 1.5 }}>
              O plantão da noite <strong>atravessa a meia-noite</strong>: um lançamento às 02h de
              amanhã entra no turno que começou hoje às 19h. Agora é o turno{" "}
              <strong>{TURNOS.find(t => t.chave === turnoDe(new Date().toISOString()).turno)?.rotulo || "—"}</strong> do
              plantão de {(turnoDe(new Date().toISOString()).diaPlantao || hoje).split("-").reverse().join("/")}.
            </div>
          </div>

          {/* 🔴 O ACUMULADO, dia a dia */}
          <div style={cx.card}>
            <div style={{ ...cx.rotulo, marginBottom: 8 }}>Acumulado — a soma corrente, que é o número que mata</div>
            <table style={cx.tabela}>
              <thead>
                <tr>
                  <th style={cx.th}>Dia</th>
                  <th style={{ ...cx.th, textAlign: "right" }}>Entradas</th>
                  <th style={{ ...cx.th, textAlign: "right" }}>Saídas</th>
                  <th style={{ ...cx.th, textAlign: "right" }}>Do dia</th>
                  <th style={{ ...cx.th, textAlign: "right" }}>Acumulado</th>
                  <th style={cx.th}>Turnos em branco</th>
                </tr>
              </thead>
              <tbody>
                {acum.linha.map(l => (
                  <tr key={l.dia}>
                    <td style={{ ...cx.td, whiteSpace: "nowrap" }}>{l.dia.split("-").reverse().join("/")}</td>
                    <td style={{ ...cx.td, textAlign: "right" }}>{l.entradas == null ? "—" : fmtNum(l.entradas)}</td>
                    <td style={{ ...cx.td, textAlign: "right" }}>{l.saidas == null ? "—" : fmtNum(l.saidas)}</td>
                    <td style={{ ...cx.td, textAlign: "right", fontWeight: 600 }}>{l.balanco == null ? "—" : fmtMl(l.balanco)}</td>
                    <td style={{
                      ...cx.td, textAlign: "right", fontWeight: 800,
                      color: l.acumulado == null ? "var(--text-muted)"
                        : l.acumulado > 3000 ? NIVEL_COR.vermelho
                        : l.acumulado > 1500 ? NIVEL_COR.laranja : "var(--text)",
                    }}>{l.acumulado == null ? "—" : fmtMl(l.acumulado)}</td>
                    <td style={cx.td}>
                      {l.turnosVazios.length === 0
                        ? <Tag cor="verde">completo</Tag>
                        : <Tag cor="amarelo">{l.turnosVazios.join(", ")}</Tag>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 10, lineHeight: 1.5 }}>
              Dia sem lançamento tem balanço <strong>&mdash;</strong>, não zero, e não move o
              acumulado. {acum.turnosFurados > 0 && (
                <>Os <strong>{acum.turnosFurados} turnos em branco</strong> da janela dizem quanto
                deste acumulado é chute.</>
              )}
            </div>
          </div>

          {/* Lançar */}
          <div style={cx.card}>
            <div style={{ ...cx.rotulo, marginBottom: 8 }}>Lançar</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <span style={cx.rotulo}>Sentido</span>
                <select value={sentido} onChange={e => {
                  const s = e.target.value;
                  setSentido(s);
                  setVia(s === "entrada" ? "soro" : "diurese");
                }} style={cx.input}>
                  <option value="entrada">Entrada</option>
                  <option value="saida">Saída</option>
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 200px" }}>
                <span style={cx.rotulo}>Via</span>
                <select value={via} onChange={e => setVia(e.target.value)} style={cx.input}>
                  {vias.map(v => <option key={v.chave} value={v.chave}>{v.rotulo}</option>)}
                </select>
              </label>
              {viaAtual?.pedeSitio && (
                <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 150px" }}>
                  <span style={cx.rotulo}>Qual (sítio)</span>
                  <input value={sitio} onChange={e => setSitio(e.target.value)}
                         placeholder="ex.: dreno torácico direito" style={cx.input} />
                </label>
              )}
              <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <span style={cx.rotulo}>Volume (mL)</span>
                <input value={volume} onChange={e => setVolume(e.target.value)} inputMode="numeric"
                       placeholder="0" style={{ ...cx.input, width: 110 }} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <span style={cx.rotulo}>Quando (vazio = agora)</span>
                <input type="datetime-local" value={momento} onChange={e => setMomento(e.target.value)} style={cx.input} />
              </label>
              <button onClick={gravar} disabled={gravando || !canEdit} style={{
                ...cx.botao, opacity: gravando || !canEdit ? 0.55 : 1,
              }}>{gravando ? "Lançando…" : "Lançar"}</button>
            </div>

            {viaAtual?.estimada && (
              <Nota cor={NIVEL_COR.amarelo}>
                <strong>Perda insensível é ESTIMATIVA, não medida.</strong> A marca viaja com o
                lançamento e aparece no total do turno.{" "}
                {insensivel.valor != null
                  ? <>Para este paciente, 24 h dariam <strong>≈ {fmtNum(insensivel.valor)} mL</strong>{" "}
                     ({insensivel.porQue}).</>
                  : <>Sem peso registrado não há como estimar.</>}
              </Nota>
            )}

            {viaAtual?.pedeSitio && (
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 8 }}>
                O sítio é pedido porque dois drenos não podem somar cegos num só — quando o
                débito sobe, a pergunta é <em>qual</em> dreno subiu.
              </div>
            )}

            {!canEdit && (
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 8 }}>
                Seu perfil tem a UTI em leitura.
              </div>
            )}
            {erro && <div style={{ fontSize: 12.5, color: NIVEL_COR.vermelho, marginTop: 8, lineHeight: 1.5 }}>{erro}</div>}
          </div>

          {/* Os lançamentos */}
          <div style={cx.card}>
            <div style={{ ...cx.rotulo, marginBottom: 8 }}>
              Lançamentos dos últimos 7 dias — {bal.lancamentos.length}
              {bal.substituidos > 0 && (
                <span style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0, color: "var(--text-muted)" }}>
                  {" "}· {bal.substituidos} substituído(s) por correção, fora da soma
                </span>
              )}
            </div>
            {bal.lancamentos.length === 0 ? (
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                Nenhum lançamento na janela. A tabela é append-only: correção entra como linha
                nova apontando para a antiga, e a antiga sai da soma.
              </div>
            ) : (
              <div style={{ maxHeight: 320, overflowY: "auto" }}>
                <table style={cx.tabela}>
                  <thead>
                    <tr>
                      <th style={cx.th}>Quando</th>
                      <th style={cx.th}>Via</th>
                      <th style={{ ...cx.th, textAlign: "right" }}>Volume</th>
                      <th style={cx.th}>Quem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bal.lancamentos.map(l => (
                      <tr key={l.id}>
                        <td style={{ ...cx.td, whiteSpace: "nowrap", fontSize: 12 }}>
                          {String(l.momento).slice(8, 10)}/{String(l.momento).slice(5, 7)} {horaDe(l.momento)}
                        </td>
                        <td style={cx.td}>
                          {VIAS[l.via]?.rotulo || l.via}
                          {l.sitio && <span style={{ color: "var(--text-muted)", fontSize: 11.5 }}> · {l.sitio}</span>}
                          {l.estimado && <> <Tag cor="amarelo">estimado</Tag></>}
                        </td>
                        <td style={{
                          ...cx.td, textAlign: "right", fontWeight: 600,
                          color: l.sentido === "entrada" ? AZUL : NIVEL_COR.laranja,
                        }}>
                          {l.sentido === "entrada" ? "+" : "−"}{fmtNum(l.volume_ml)}
                        </td>
                        <td style={{ ...cx.td, fontSize: 11.5, color: "var(--text-muted)" }}>{l.profissional_nome || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
