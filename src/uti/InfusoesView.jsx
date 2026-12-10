// ═══════════════════════════════════════════════════════════
// INFUSÕES CONTÍNUAS — a conta mais repetida da UTI
//
// A bomba mostra mL/h; a prescrição fala em dose. A conversão é feita de
// cabeça ou na calculadora do celular, dezenas de vezes por dia.
//
// ── 🔴 O QUE ESTA TELA IMPEDE ───────────────────────────────
//
// NÃO É O ERRO DE ARITMÉTICA. É O ERRO DE UNIDADE.
//
// A unidade VEM DA DROGA e não é escolhida pelo usuário. Noradrenalina em
// µg/kg/min, fentanil em µg/kg/HORA (fator 60 entre os dois),
// nitroglicerina em µg/min SEM peso (fator 70 num adulto), vasopressina em
// U/min. Um campo único de unidade convidaria alguém a digitar fentanil em
// µg/kg/min, e 2 µg/kg/min é sessenta vezes a dose de 2 µg/kg/h.
//
// Então: escolhida a droga, a tela mostra a unidade dela, pede peso só se
// a droga é por peso, e calcula nos dois sentidos — dose a partir da vazão
// (o que a bomba está fazendo) e vazão a partir da dose (o que a
// prescrição pede).
//
// ⚠️ APOIO AO CÁLCULO, NÃO PRESCRIÇÃO. A conduta é do médico.
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useCallback, useMemo } from "react";
import { carregarMapa, carregarInfusoes, abrirInfusao, encerrarInfusao } from "./dados.js";
import { DROGAS, ORDEM_DROGAS, doseDaVazao, vazaoDaDose, resumoDeInfusoes } from "./vasoativas.js";
import { cx, AZUL, NIVEL_COR, Falha, Tag, Nota, fmtNum, dataHoraDe } from "./estilo.jsx";

export default function InfusoesView({ sb, currentUser, canEdit, leitoInicial }) {
  const [mapa, setMapa] = useState({ leitos: [], incompleto: false });
  const [sel, setSel] = useState(leitoInicial?.admissao?.id ?? null);
  const [inf, setInf] = useState({ abertas: [], encerradas: [], incompleto: false });
  const [carregando, setCarregando] = useState(true);
  const [msg, setMsg] = useState(null);

  const [droga, setDroga] = useState("noradrenalina");
  const [dilMg, setDilMg] = useState("");
  const [dilU, setDilU] = useState("");
  const [dilVol, setDilVol] = useState("");
  const [vazao, setVazao] = useState("");
  const [doseAlvo, setDoseAlvo] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    const m = await carregarMapa(sb).catch(() => ({ leitos: [], incompleto: true }));
    setMapa(m);
    const comAdm = m.leitos.filter(l => l.admissao);
    const alvo = sel ?? comAdm[0]?.admissao?.id ?? null;
    if (alvo !== sel) setSel(alvo);
    if (alvo != null) setInf(await carregarInfusoes(sb, alvo).catch(() => ({ abertas: [], encerradas: [], incompleto: true })));
    setCarregando(false);
  }, [sb, sel]);
  useEffect(() => { carregar(); }, [carregar]);

  const leito = mapa.leitos.find(l => l.admissao?.id === sel) || null;
  const adm = leito?.admissao || null;
  const peso = adm?.peso_kg ?? null;
  const d = DROGAS[droga];

  // A diluição: a do formulário se preenchida, senão a padrão da droga.
  const diluicao = useMemo(() => {
    if (dilVol && (dilMg || dilU)) {
      return { mg: dilMg || undefined, unidades: dilU || undefined, volume_ml: dilVol, rotulo: "diluição informada" };
    }
    return undefined;
  }, [dilMg, dilU, dilVol]);

  const calcDose = useMemo(
    () => doseDaVazao({ droga, vazao_ml_h: vazao, peso_kg: peso, diluicao }),
    [droga, vazao, peso, diluicao],
  );
  const calcVazao = useMemo(
    () => vazaoDaDose({ droga, dose: doseAlvo, peso_kg: peso, diluicao }),
    [droga, doseAlvo, peso, diluicao],
  );
  const resumo = useMemo(
    () => resumoDeInfusoes(inf.abertas.map(i => ({
      droga: i.droga, vazao_ml_h: i.vazao_ml_h, peso_kg: i.peso_kg ?? peso,
      diluicao: i.diluicao_volume_ml ? { mg: i.diluicao_mg, unidades: i.diluicao_unidades, volume_ml: i.diluicao_volume_ml } : undefined,
      id: i.id, inicio_em: i.inicio_em,
    })), peso),
    [inf.abertas, peso],
  );

  async function abrir() {
    setMsg(null);
    const r = await abrirInfusao(sb, {
      admissao_id: adm.id, prontuario: adm.prontuario, droga,
      diluicao_mg: dilMg || d.diluicaoPadrao?.mg || null,
      diluicao_unidades: dilU || d.diluicaoPadrao?.unidades || null,
      diluicao_volume_ml: dilVol || d.diluicaoPadrao?.volume_ml || null,
      vazao_ml_h: vazao,
      dose: calcDose.valor, dose_unidade: calcDose.valor != null ? calcDose.unidade : null,
      peso_kg: peso,
    }, currentUser);
    setMsg(r.ok ? { texto: `${d.nome} registrada.` } : { erro: true, texto: r.motivo });
    if (r.ok) { setVazao(""); setInf(await carregarInfusoes(sb, adm.id).catch(() => inf)); }
  }

  async function encerrar(id) {
    const r = await encerrarInfusao(sb, id, "encerrada na tela", currentUser);
    if (r.ok) setInf(await carregarInfusoes(sb, adm.id).catch(() => inf));
    else setMsg({ erro: true, texto: r.motivo });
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
              <option key={l.admissao.id} value={l.admissao.id}>{l.leito} · {l.iniciais || "??"} · {l.prontuario}</option>
            ))}
          </select>
        </label>
        <button onClick={carregar} disabled={carregando} style={cx.botaoVazio}>{carregando ? "Atualizando…" : "Atualizar"}</button>
      </div>

      <Falha quando={mapa.incompleto || inf.incompleto} oQue="os leitos ou as infusões" />

      {!adm ? <Nota>Escolha um paciente com admissão aberta na UTI.</Nota> : (
        <>
          {peso == null && d.porPeso && (
            <Nota cor={NIVEL_COR.vermelho}>
              <strong>Este paciente não tem peso registrado</strong>, e {d.nome.toLowerCase()} é
              dosada em {d.unidade}. Sem o peso, <strong>a dose não existe</strong> — a tela não
              vai mostrar um número aproximado. Registre o peso na aba <em>Admissão</em>.
            </Nota>
          )}

          {/* As infusões abertas, uma por uma */}
          <div style={cx.card}>
            <div style={{ ...cx.rotulo, marginBottom: 8 }}>
              Em curso — {inf.abertas.length} infusão(ões)
              {resumo.vasopressores > 0 && (
                <span style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0, color: "var(--text-muted)" }}>
                  {" "}· {resumo.vasopressores} vasopressor(es), {resumo.sedativos} sedativo(s)
                </span>
              )}
            </div>
            {inf.abertas.length === 0 ? (
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>Nenhuma infusão contínua aberta.</div>
            ) : (
              <table style={cx.tabela}>
                <thead>
                  <tr>
                    <th style={cx.th}>Droga</th>
                    <th style={cx.th}>Diluição</th>
                    <th style={{ ...cx.th, textAlign: "right" }}>Vazão</th>
                    <th style={{ ...cx.th, textAlign: "right" }}>Dose</th>
                    <th style={cx.th}>Desde</th>
                    <th style={cx.th}></th>
                  </tr>
                </thead>
                <tbody>
                  {resumo.linhas.map(l => (
                    <tr key={l.id}>
                      <td style={cx.td}>
                        <div style={{ fontWeight: 600, fontSize: 12.5 }}>{l.info?.nome || l.droga}</div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{l.info?.classe}</div>
                      </td>
                      <td style={{ ...cx.td, fontSize: 11.5, color: "var(--text-muted)" }}>
                        {l.concentracao?.porQue || "—"}
                      </td>
                      <td style={{ ...cx.td, textAlign: "right" }}>{l.vazao_ml_h == null ? "—" : `${fmtNum(l.vazao_ml_h, 1)} mL/h`}</td>
                      <td style={{ ...cx.td, textAlign: "right" }}>
                        {l.valor == null ? (
                          <Tag cor="amarelo" titulo={l.porQue}>não calculada</Tag>
                        ) : (
                          <>
                            <div style={{ fontWeight: 700, color: l.nivel ? NIVEL_COR[l.nivel] : undefined }}>
                              {fmtNum(l.valor, l.valor < 1 ? 3 : 2)}
                            </div>
                            <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{l.unidade}</div>
                          </>
                        )}
                      </td>
                      <td style={{ ...cx.td, fontSize: 12, whiteSpace: "nowrap" }}>{dataHoraDe(l.inicio_em)}</td>
                      <td style={cx.td}>
                        <button type="button" onClick={() => encerrar(l.id)} disabled={!canEdit}
                                style={{ ...cx.botaoVazio, opacity: canEdit ? 1 : 0.5, fontSize: 11.5 }}>Encerrar</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {resumo.emDoseAlta.length > 0 && (
              <Nota cor={NIVEL_COR.laranja}>
                <strong>Dose alta:</strong>{" "}
                {resumo.emDoseAlta.map(l => `${l.info?.nome || l.droga} (${l.aviso || "acima da faixa usual"})`).join(" · ")}
              </Nota>
            )}
            {resumo.alertas.length > 0 && resumo.alertas.map((a, i) => (
              <Nota key={i} cor={NIVEL_COR.amarelo}><strong>{a.droga}:</strong> {a.alerta}</Nota>
            ))}
            {resumo.semCalculo > 0 && (
              <div style={{ fontSize: 11.5, color: NIVEL_COR.amarelo, marginTop: 6 }}>
                {resumo.semCalculo} infusão(ões) sem dose calculável — falta peso ou diluição.
              </div>
            )}

            {inf.abertas.length > 1 && (
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 10, lineHeight: 1.5 }}>
                🔴 As doses aparecem <strong>uma por uma</strong>, nunca somadas numa &ldquo;dose
                equivalente de noradrenalina&rdquo;. Os fatores de conversão entre vasopressores
                divergem entre as publicações, especialmente para vasopressina e fenilefrina, e um
                fator errado faria este paciente parecer menos grave do que está.
              </div>
            )}
          </div>

          {/* A calculadora */}
          <div style={cx.card}>
            <div style={{ ...cx.rotulo, marginBottom: 10 }}>Calcular e registrar</div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10, alignItems: "flex-end" }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 230px" }}>
                <span style={cx.rotulo}>Droga</span>
                <select value={droga} onChange={e => { setDroga(e.target.value); setDilMg(""); setDilU(""); setDilVol(""); }} style={cx.input}>
                  {ORDEM_DROGAS.map(k => <option key={k} value={k}>{DROGAS[k].nome} — {DROGAS[k].unidade}</option>)}
                </select>
              </label>
              <div style={{ flex: "1 1 260px", fontSize: 11.5, lineHeight: 1.5 }}>
                <Tag cor={AZUL}>{d.unidade}</Tag>{" "}
                <Tag cor={d.porPeso ? "verde" : "laranja"}>{d.porPeso ? "por peso" : "SEM peso"}</Tag>{" "}
                <Tag cor={AZUL}>faixa usual {d.faixaUsual[0]}–{d.faixaUsual[1]}</Tag>
                <div style={{ color: "var(--text-muted)", marginTop: 4 }}>
                  Diluição padrão: {d.diluicaoPadrao?.rotulo || "—"}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12, alignItems: "flex-end" }}>
              {d.emUnidades ? (
                <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "0 1 130px" }}>
                  <span style={cx.rotulo}>Unidades na bolsa</span>
                  <input value={dilU} onChange={e => setDilU(e.target.value)} inputMode="decimal"
                         placeholder={String(d.diluicaoPadrao?.unidades ?? "")} style={cx.input} />
                </label>
              ) : (
                <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "0 1 130px" }}>
                  <span style={cx.rotulo}>mg na bolsa</span>
                  <input value={dilMg} onChange={e => setDilMg(e.target.value)} inputMode="decimal"
                         placeholder={String(d.diluicaoPadrao?.mg ?? "")} style={cx.input} />
                </label>
              )}
              <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "0 1 130px" }}>
                <span style={cx.rotulo}>Volume total (mL)</span>
                <input value={dilVol} onChange={e => setDilVol(e.target.value)} inputMode="numeric"
                       placeholder={String(d.diluicaoPadrao?.volume_ml ?? "")} style={cx.input} />
              </label>
              <div style={{ flex: "1 1 200px", fontSize: 11.5, color: "var(--text-muted)" }}>
                {diluicao ? "Usando a diluição informada." : "Em branco = a diluição padrão acima."}
              </div>
            </div>

            <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
              {/* Vazão → dose */}
              <div style={{ flex: "1 1 280px", border: "1px solid var(--border)", borderRadius: 10, padding: "11px 13px" }}>
                <div style={{ ...cx.rotulo, marginBottom: 7 }}>A bomba está em… → que dose?</div>
                <label style={{ display: "flex", flexDirection: "column", gap: 3, marginBottom: 8 }}>
                  <span style={{ fontSize: 10.5, color: "var(--text-muted)" }}>Vazão (mL/h)</span>
                  <input value={vazao} onChange={e => setVazao(e.target.value)} inputMode="decimal"
                         placeholder="10" style={{ ...cx.input, width: 120 }} />
                </label>
                {calcDose.valor != null ? (
                  <>
                    <div style={{ fontSize: 24, fontWeight: 800, color: calcDose.nivel ? NIVEL_COR[calcDose.nivel] : "var(--text)" }}>
                      {fmtNum(calcDose.valor, calcDose.valor < 1 ? 3 : 2)}
                      <span style={{ fontSize: 12, fontWeight: 600, marginLeft: 5, color: "var(--text-muted)" }}>{calcDose.unidade}</span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4, lineHeight: 1.45 }}>{calcDose.porQue}</div>
                    {calcDose.aviso && (
                      <div style={{ fontSize: 11.5, color: NIVEL_COR[calcDose.nivel] || NIVEL_COR.amarelo, marginTop: 5, lineHeight: 1.45 }}>
                        {calcDose.aviso}
                      </div>
                    )}
                    <button type="button" onClick={abrir} disabled={!canEdit}
                            style={{ ...cx.botao, marginTop: 10, opacity: canEdit ? 1 : 0.55 }}>
                      Registrar esta infusão
                    </button>
                  </>
                ) : (
                  <div style={{ fontSize: 12, color: NIVEL_COR.amarelo, lineHeight: 1.5 }}>{calcDose.porQue}</div>
                )}
              </div>

              {/* Dose → vazão */}
              <div style={{ flex: "1 1 280px", border: "1px solid var(--border)", borderRadius: 10, padding: "11px 13px" }}>
                <div style={{ ...cx.rotulo, marginBottom: 7 }}>A prescrição pede… → que vazão?</div>
                <label style={{ display: "flex", flexDirection: "column", gap: 3, marginBottom: 8 }}>
                  <span style={{ fontSize: 10.5, color: "var(--text-muted)" }}>Dose em {d.unidade}</span>
                  <input value={doseAlvo} onChange={e => setDoseAlvo(e.target.value)} inputMode="decimal"
                         placeholder={String(d.faixaUsual[0])} style={{ ...cx.input, width: 120 }} />
                </label>
                {calcVazao.valor != null ? (
                  <>
                    <div style={{ fontSize: 24, fontWeight: 800 }}>
                      {fmtNum(calcVazao.valor, 2)}
                      <span style={{ fontSize: 12, fontWeight: 600, marginLeft: 5, color: "var(--text-muted)" }}>mL/h</span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4, lineHeight: 1.45 }}>{calcVazao.porQue}</div>
                    {calcVazao.aviso && (
                      <div style={{ fontSize: 11.5, color: NIVEL_COR[calcVazao.nivel] || NIVEL_COR.amarelo, marginTop: 5, lineHeight: 1.45 }}>
                        {calcVazao.aviso}
                      </div>
                    )}
                    <button type="button" onClick={() => setVazao(String(calcVazao.valor))}
                            style={{ ...cx.botaoVazio, marginTop: 10 }}>
                      Usar como vazão ao lado
                    </button>
                  </>
                ) : (
                  <div style={{ fontSize: 12, color: NIVEL_COR.amarelo, lineHeight: 1.5 }}>{calcVazao.porQue}</div>
                )}
              </div>
            </div>

            {msg && <Nota cor={msg.erro ? NIVEL_COR.vermelho : NIVEL_COR.verde}>{msg.texto}</Nota>}

            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 12, lineHeight: 1.55 }}>
              🔴 <strong>A unidade vem da droga, não do usuário.</strong> {d.nome} é dosada em{" "}
              <strong>{d.unidade}</strong>
              {d.porPeso ? ", por quilo de peso" : ", e NÃO por quilo"}. Trocar minuto por hora é
              um fator 60; esquecer o peso num adulto de 70 kg é um fator 70. A tela não oferece
              um campo de unidade livre justamente para que ninguém digite a dose certa na
              unidade errada.
              <br />
              <strong>Apoio ao cálculo, não prescrição</strong> — a conduta é do médico.
            </div>
          </div>

          {inf.encerradas.length > 0 && (
            <div style={cx.card}>
              <div style={{ ...cx.rotulo, marginBottom: 8 }}>Encerradas — {inf.encerradas.length}</div>
              <div style={{ maxHeight: 220, overflowY: "auto" }}>
                <table style={cx.tabela}>
                  <thead>
                    <tr>
                      <th style={cx.th}>Droga</th>
                      <th style={{ ...cx.th, textAlign: "right" }}>Dose registrada</th>
                      <th style={cx.th}>Início</th>
                      <th style={cx.th}>Fim</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inf.encerradas.map(i => (
                      <tr key={i.id}>
                        <td style={cx.td}>{DROGAS[i.droga]?.nome || i.droga}</td>
                        <td style={{ ...cx.td, textAlign: "right" }}>
                          {i.dose == null ? "—" : `${fmtNum(i.dose, i.dose < 1 ? 3 : 2)} ${i.dose_unidade || ""}`}
                        </td>
                        <td style={{ ...cx.td, fontSize: 12 }}>{dataHoraDe(i.inicio_em)}</td>
                        <td style={{ ...cx.td, fontSize: 12 }}>{dataHoraDe(i.fim_em)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
