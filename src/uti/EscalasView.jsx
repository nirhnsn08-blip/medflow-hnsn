// ═══════════════════════════════════════════════════════════
// ESCALAS DA UTI, CAM-ICU E SOFA
//
// Três coisas numa aba porque são a mesma visita à beira do leito, e
// separá-las faria a enfermeira abrir três telas para um paciente.
//
// ── A ORDEM NÃO É ARBITRÁRIA ────────────────────────────────
//
// O RASS VEM PRIMEIRO, e as outras escalas se ajustam a ele:
//
//   · RASS ≤ −4  → o CAM-ICU fica NÃO AVALIÁVEL (o paciente não responde
//     a estímulo verbal, então o teste de atenção não pode ser aplicado).
//     Não é "sem delirium": é um terceiro resultado, e registrar negativo
//     aqui é como um serviço passa a achar que tem prevalência baixa.
//   · RASS ≤ −2  → a escala de dor 0–10 não se aplica. Quem não fala não
//     dá nota para a própria dor, e a tela cobra BPS ou CPOT.
//   · RASS ≤ −1  → o MRC (força) não é aplicável: ele exige paciente
//     desperto e cooperativo, e zero de força em quem está sedado é zero
//     de sedação, não fraqueza adquirida na UTI.
//
// ── O SOFA ──────────────────────────────────────────────────
//
// Calculado com os cortes à vista, e SISTEMA NÃO MEDIDO NÃO VALE ZERO
// PONTO. "SOFA 6" e "SOFA 6 de quatro sistemas" são informações
// diferentes, e comparar com ontem só vale se os dois dias mediram os
// mesmos sistemas — senão o painel "mostra melhora" no dia em que o
// laboratório não rodou.
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useCallback, useMemo } from "react";
import { carregarMapa, carregarSofa, aplicarEscala, lancarSofa } from "./dados.js";
import { ESCALAS, ORDEM_ESCALAS_UTI } from "../clinico/escalas-catalogo.js";
import { scoreEscala } from "../clinico/escalas-enfermagem.js";
import { ASPECTOS, avaliarCamIcu, RASS_NAO_AVALIAVEL } from "./delirium.js";
import { SISTEMAS_SOFA, calcularSofa, deltaSofa } from "./gravidade.js";
import { todayStr } from "../util/datas.js";
import { cx, AZUL, NIVEL_COR, Falha, Metrica, Tag, Nota, dataHoraDe } from "./estilo.jsx";

const RASS_NAO_RELATA_DOR = -2;
const RASS_NAO_COOPERA = -1;

/** Uma escala do catálogo, renderizada pelos seus próprios itens. */
function Escala({ tipo, onAplicar, canEdit, bloqueio }) {
  const def = ESCALAS[tipo];
  const [itens, setItens] = useState({});
  const [gravando, setGravando] = useState(false);
  const score = useMemo(() => scoreEscala(tipo, itens), [tipo, itens]);

  if (!def) return null;

  async function aplicar() {
    setGravando(true);
    await onAplicar({ tipo, itens, score });
    setGravando(false);
    setItens({});
  }

  return (
    <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "11px 13px", marginBottom: 9 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <strong style={{ fontSize: 13 }}>{def.nome}</strong>
        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{def.sub}</span>
        {score != null && <Tag cor={AZUL}>score {score}</Tag>}
        {bloqueio && <Tag cor="vermelho" titulo={bloqueio}>não aplicável agora</Tag>}
      </div>

      {bloqueio ? (
        <div style={{ fontSize: 12, color: NIVEL_COR.vermelho, lineHeight: 1.5 }}>{bloqueio}</div>
      ) : (
        <>
          {def.tipo === "soma" && def.itens.map(i => (
            <div key={i.chave} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12, minWidth: 190, color: "var(--text-2)" }}>{i.rotulo}</span>
              <select value={itens[i.chave] ?? ""} onChange={e => setItens({ ...itens, [i.chave]: e.target.value === "" ? undefined : Number(e.target.value) })}
                      style={{ ...cx.input, fontSize: 12, padding: "5px 8px", flex: "1 1 180px" }}>
                <option value="">—</option>
                {i.opcoes.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            </div>
          ))}

          {def.tipo === "opcoes" && (
            <select value={itens.valor ?? ""} onChange={e => setItens({ valor: e.target.value === "" ? undefined : Number(e.target.value) })}
                    style={{ ...cx.input, width: "100%" }}>
              <option value="">— escolha —</option>
              {def.opcoes.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
          )}

          {def.tipo === "valor" && (
            <input value={itens.valor ?? ""} inputMode="numeric"
                   onChange={e => setItens({ valor: e.target.value === "" ? undefined : Number(e.target.value) })}
                   placeholder={`${def.min}–${def.max}`} style={{ ...cx.input, width: 120 }} />
          )}

          <button type="button" onClick={aplicar} disabled={gravando || !canEdit || score == null}
                  style={{ ...cx.botao, marginTop: 8, opacity: gravando || !canEdit || score == null ? 0.5 : 1 }}>
            {gravando ? "Gravando…" : "Aplicar"}
          </button>
        </>
      )}
    </div>
  );
}

function CamIcu({ rass, onAplicar, canEdit }) {
  const [resp, setResp] = useState({});
  const r = useMemo(() => avaliarCamIcu({ rass, ...resp }), [rass, resp]);
  const [gravando, setGravando] = useState(false);

  const cor = r.resultado === "positivo" ? "vermelho"
    : r.resultado === "negativo" ? "verde"
    : r.resultado === "nao_avaliavel" ? "laranja" : "amarelo";
  const rotulo = r.resultado === "positivo" ? "CAM-ICU POSITIVO — delirium presente"
    : r.resultado === "negativo" ? "CAM-ICU negativo"
    : r.resultado === "nao_avaliavel" ? "NÃO AVALIÁVEL"
    : "incompleto";

  async function aplicar() {
    setGravando(true);
    await onAplicar({
      tipo: "cam_icu",
      itens: { ...resp, rass, resultado: r.resultado, por_que: r.porQue },
      score: null,
      classificacao: rotulo,
      nivel: cor,
    });
    setGravando(false);
    setResp({});
  }

  return (
    <div style={{
      border: `1px solid color-mix(in srgb, ${NIVEL_COR[cor]} 35%, var(--border))`,
      borderRadius: 10, padding: "12px 14px", marginBottom: 12,
    }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <strong style={{ fontSize: 13 }}>CAM-ICU</strong>
        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Rastreio de delirium</span>
        <Tag cor={cor} forte={r.resultado === "positivo"}>{rotulo}</Tag>
      </div>

      <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 10, lineHeight: 1.5 }}>{r.porQue}</div>

      {r.resultado === "nao_avaliavel" ? (
        <Nota cor={NIVEL_COR.laranja}>
          O paciente está em <strong>RASS {rass}</strong> e não responde a estímulo verbal, então
          o teste de atenção não pode ser aplicado. <strong>Isto NÃO é &ldquo;sem
          delirium&rdquo;</strong> — é rastreio impossível agora. Ele continua pendente na lista
          de trabalho e deve ser repetido quando a sedação for aliviada. Registrar negativo aqui
          é como um serviço passa a achar que tem prevalência baixa de delirium.
        </Nota>
      ) : (
        ASPECTOS.map((a, idx) => {
          if (a.derivadoDoRass) {
            return (
              <div key={a.chave} style={{ marginBottom: 9, paddingLeft: 2 }}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{a.titulo}</div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2, lineHeight: 1.45 }}>
                  {a.comoAferir}{" "}
                  {rass == null
                    ? <Tag cor="amarelo">RASS não aferido</Tag>
                    : <Tag cor={rass === 0 ? "verde" : "laranja"}>
                        RASS {rass > 0 ? `+${rass}` : rass} → {rass === 0 ? "não alterado" : "ALTERADO"}
                      </Tag>}
                </div>
              </div>
            );
          }
          const v = resp[a.chave];
          return (
            <div key={a.chave} style={{ marginBottom: 9 }}>
              <div style={{ fontSize: 12, fontWeight: 600 }}>{a.titulo}</div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", margin: "2px 0 5px", lineHeight: 1.45 }}>{a.comoAferir}</div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {[[true, "Sim", "vermelho"], [false, "Não", "verde"]].map(([val, rot, c]) => {
                  const on = v === val;
                  const cc = NIVEL_COR[c];
                  return (
                    <button key={String(val)} type="button" onClick={() => setResp({ ...resp, [a.chave]: on ? undefined : val })}
                            style={{
                              border: `1px solid ${on ? cc : "var(--border)"}`,
                              background: on ? `color-mix(in srgb, ${cc} 20%, transparent)` : "transparent",
                              color: on ? cc : "var(--text-3)", fontWeight: on ? 700 : 500,
                              fontSize: 11.5, fontFamily: "inherit", borderRadius: 7, padding: "4px 11px", cursor: "pointer",
                            }}>{rot}</button>
                  );
                })}
                <span style={{ fontSize: 11.5, color: "var(--text-3)" }}>{a.pergunta}</span>
              </div>
              {idx === 1 && resp.agudo === false && (
                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4, fontStyle: "italic" }}>
                  Sem o aspecto 1 o algoritmo já encerra negativo — os aspectos 2, 3 e 4 não mudam o resultado.
                </div>
              )}
            </div>
          );
        })
      )}

      <button type="button" onClick={aplicar} disabled={gravando || !canEdit || r.resultado === "incompleto"}
              style={{ ...cx.botao, marginTop: 6, opacity: gravando || !canEdit || r.resultado === "incompleto" ? 0.5 : 1 }}>
        {gravando ? "Gravando…" : r.resultado === "nao_avaliavel" ? "Registrar como NÃO AVALIÁVEL" : "Registrar o rastreio"}
      </button>
    </div>
  );
}

function Sofa({ sb, adm, currentUser, canEdit, onGravado }) {
  const [m, setM] = useState({});
  const [sofa, setSofa] = useState({ porDia: {}, dias: [], incompleto: false });
  const [gravando, setGravando] = useState(false);
  const hoje = todayStr();

  const carregar = useCallback(async () => {
    if (!adm) return;
    const r = await carregarSofa(sb, adm.id).catch(() => ({ porDia: {}, dias: [], incompleto: true }));
    setSofa(r);
  }, [sb, adm]);
  useEffect(() => { carregar(); }, [carregar]);

  const calc = useMemo(() => calcularSofa(m), [m]);
  const ontem = useMemo(() => {
    const ds = sofa.dias.filter(d => d < hoje);
    const ultimo = ds[ds.length - 1];
    if (!ultimo) return null;
    const reg = sofa.porDia[ultimo];
    return { dia: ultimo, calculado: calcularSofa(reg) };
  }, [sofa, hoje]);
  const delta = useMemo(() => (ontem ? deltaSofa(calc, ontem.calculado) : null), [calc, ontem]);

  const CAMPOS = {
    respiratorio: [["pao2", "PaO₂ (mmHg)"], ["fio2", "FiO₂ (0,21–1,0 ou 21–100)"]],
    coagulacao: [["plaquetas", "Plaquetas (×10³/µL)"]],
    hepatico: [["bilirrubina", "Bilirrubina total (mg/dL)"]],
    cardiovascular: [["pam_mmhg", "PAM (mmHg)"], ["noradrenalina", "Noradrenalina (µg/kg/min)"], ["dopamina", "Dopamina (µg/kg/min)"], ["dobutamina", "Dobutamina (µg/kg/min)"], ["adrenalina", "Adrenalina (µg/kg/min)"]],
    neurologico: [["glasgow", "Glasgow (3–15)"]],
    renal: [["creatinina", "Creatinina (mg/dL)"], ["diurese_24h", "Diurese 24 h (mL)"]],
  };

  async function gravar() {
    setGravando(true);
    const r = await lancarSofa(sb, {
      admissao_id: adm.id, prontuario: adm.prontuario, dia: hoje,
      medidas: m, resultado: calc,
    }, currentUser);
    setGravando(false);
    if (r.ok) { setM({}); carregar(); onGravado?.(); }
  }

  return (
    <div style={cx.card}>
      <div style={{ ...cx.rotulo, marginBottom: 10 }}>SOFA de hoje</div>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <Metrica label="SOFA calculado" valor={calc.total}
                 cor={calc.total == null ? undefined : calc.total >= 11 ? NIVEL_COR.vermelho : calc.total >= 7 ? NIVEL_COR.laranja : calc.total >= 3 ? NIVEL_COR.amarelo : NIVEL_COR.verde}
                 sub={calc.total == null ? "nenhum sistema medido — e SOFA zero seria paciente com os seis órgãos funcionando"
                   : calc.completo ? `os seis sistemas · máximo possível 24` : `de ${calc.medidos} sistema(s) · máximo possível ${calc.maximoPossivel}`} largura={180} />
        <Metrica label="Comparação com o último" valor={delta?.comparavel ? (delta.delta > 0 ? `+${delta.delta}` : String(delta.delta)) : null}
                 cor={delta?.comparavel ? (delta.piorou ? NIVEL_COR.vermelho : delta.melhorou ? NIVEL_COR.verde : undefined) : undefined}
                 sub={delta ? delta.porQue : "sem SOFA anterior nesta admissão"} largura={210} />
      </div>

      {!calc.completo && calc.medidos > 0 && (
        <Nota cor={NIVEL_COR.amarelo}>
          <strong>SOFA parcial:</strong> {calc.faltando.map(k => SISTEMAS_SOFA.find(s => s.chave === k)?.nome).join(", ")}
          {" "}sem medida. Sistema não medido <strong>não vale zero ponto</strong> — zero significa
          órgão funcionando. O número acima é a soma de {calc.medidos} de 6 sistemas, e comparar
          com um SOFA completo compara coisas diferentes.
        </Nota>
      )}

      {SISTEMAS_SOFA.map(s => {
        const p = calc.porSistema[s.chave];
        return (
          <div key={s.chave} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px", marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
              <strong style={{ fontSize: 12.5 }}>{s.nome}</strong>
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{s.medida}</span>
              {p == null
                ? <Tag cor="amarelo" titulo="Não medido — e não vale zero ponto">não medido</Tag>
                : <Tag cor={p === 0 ? "verde" : p <= 2 ? "amarelo" : p === 3 ? "laranja" : "vermelho"} forte={p >= 3}>{p} ponto{p === 1 ? "" : "s"}</Tag>}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 5 }}>
              {CAMPOS[s.chave].map(([k, label]) => (
                <label key={k} style={{ display: "flex", flexDirection: "column", gap: 2, flex: "0 1 150px" }}>
                  <span style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{label}</span>
                  <input value={m[k] ?? ""} inputMode="decimal"
                         onChange={e => setM({ ...m, [k]: e.target.value })}
                         style={{ ...cx.input, fontSize: 12, padding: "5px 8px" }} />
                </label>
              ))}
              {s.chave === "respiratorio" && (
                <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, alignSelf: "flex-end", paddingBottom: 6 }}>
                  <input type="checkbox" checked={m.suporte_ventilatorio === true}
                         onChange={e => setM({ ...m, suporte_ventilatorio: e.target.checked })} />
                  Em suporte ventilatório
                </label>
              )}
            </div>
            <div style={{ fontSize: 10.5, color: "var(--text-muted)", lineHeight: 1.45 }}>
              <strong>Cortes:</strong> {s.corte}
              {s.nota && <div style={{ marginTop: 3, fontStyle: "italic" }}>{s.nota}</div>}
            </div>
          </div>
        );
      })}

      <button type="button" onClick={gravar} disabled={gravando || !canEdit || calc.total == null}
              style={{ ...cx.botao, opacity: gravando || !canEdit || calc.total == null ? 0.5 : 1 }}>
        {gravando ? "Gravando…" : "Gravar o SOFA de hoje"}
      </button>

      {sofa.dias.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ ...cx.rotulo, marginBottom: 6 }}>Histórico — {sofa.dias.length} dia(s)</div>
          <table style={cx.tabela}>
            <thead>
              <tr>
                <th style={cx.th}>Dia</th>
                <th style={{ ...cx.th, textAlign: "right" }}>Total</th>
                <th style={cx.th}>Completo</th>
                <th style={cx.th}>Sem medida</th>
              </tr>
            </thead>
            <tbody>
              {[...sofa.dias].reverse().map(d => {
                const reg = sofa.porDia[d];
                return (
                  <tr key={d}>
                    <td style={{ ...cx.td, whiteSpace: "nowrap" }}>{d.split("-").reverse().join("/")}</td>
                    <td style={{ ...cx.td, textAlign: "right", fontWeight: 700 }}>{reg.total ?? "—"}</td>
                    <td style={cx.td}>{reg.completo ? <Tag cor="verde">6 de 6</Tag> : <Tag cor="amarelo">parcial</Tag>}</td>
                    <td style={{ ...cx.td, fontSize: 11.5, color: "var(--text-muted)" }}>
                      {(reg.faltando || []).map(k => SISTEMAS_SOFA.find(s => s.chave === k)?.nome).join(", ") || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function EscalasView({ sb, currentUser, canEdit, leitoInicial }) {
  const [mapa, setMapa] = useState({ leitos: [], incompleto: false });
  const [sel, setSel] = useState(leitoInicial?.admissao?.id ?? null);
  const [carregando, setCarregando] = useState(true);
  const [msg, setMsg] = useState(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const m = await carregarMapa(sb).catch(() => ({ leitos: [], incompleto: true }));
    setMapa(m);
    const comAdm = m.leitos.filter(l => l.admissao);
    if (sel == null && comAdm[0]) setSel(comAdm[0].admissao.id);
    setCarregando(false);
  }, [sb, sel]);
  useEffect(() => { carregar(); }, [carregar]);

  const leito = mapa.leitos.find(l => l.admissao?.id === sel) || null;
  const adm = leito?.admissao || null;
  const rass = leito?.escalas?.rass?.score ?? null;

  async function aplicar({ tipo, itens, score, classificacao, nivel }) {
    setMsg(null);
    const r = await aplicarEscala(sb, {
      prontuario: adm.prontuario, episodio_id: adm.episodio_id,
      tipo, itens, score, classificacao, nivel,
    }, currentUser);
    setMsg(r.ok ? { texto: "Registrado em enf_escalas." } : { erro: true, texto: r.motivo });
    if (r.ok) carregar();
  }

  // 🔴 O RASS GOVERNA O QUE É APLICÁVEL.
  function bloqueioDe(tipo) {
    if (rass == null) return null;
    if (tipo === "dor" && rass <= RASS_NAO_RELATA_DOR) {
      return `RASS ${rass}: o paciente não consegue dar nota para a própria dor. Use BPS ou CPOT — "sem queixa de dor" em paciente sedado não é ausência de dor.`;
    }
    if (tipo === "mrc" && rass <= RASS_NAO_COOPERA) {
      return `RASS ${rass}: o MRC exige paciente desperto e cooperativo. Zero de força em quem está sedado mede a sedação, não fraqueza adquirida na UTI.`;
    }
    if ((tipo === "bps" || tipo === "cpot" || tipo === "glasgow") && rass <= RASS_NAO_AVALIAVEL - 1) {
      return null;   // BPS e CPOT servem justamente para RASS baixo
    }
    return null;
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

      <Falha quando={mapa.incompleto} oQue="os leitos ou as escalas" />

      {!adm ? (
        <Nota>Escolha um paciente com admissão aberta na UTI.</Nota>
      ) : (
        <>
          {/* O RASS atual, em destaque, porque ele governa o resto */}
          <div style={{ ...cx.card, borderColor: `color-mix(in srgb, ${AZUL} 35%, var(--border))` }}>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
              <div>
                <div style={cx.rotulo}>RASS atual</div>
                <div style={{ fontSize: 28, fontWeight: 800, marginTop: 2 }}>
                  {rass == null ? "—" : rass > 0 ? `+${rass}` : rass}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {leito.escalas.rass ? dataHoraDe(leito.escalas.rass.aferido_em) : "nunca aferido"}
                </div>
              </div>
              <div style={{ flex: "1 1 300px", fontSize: 12.5, lineHeight: 1.55, color: "var(--text-2)" }}>
                {rass == null
                  ? <>Afira o RASS primeiro. <strong>Sem ele</strong>, o CAM-ICU não conclui, a
                     escolha da escala de dor não se decide e o MRC não se sabe aplicável.</>
                  : rass <= RASS_NAO_AVALIAVEL
                  ? <>Em RASS {rass} o paciente <strong>não responde a estímulo verbal</strong>: o
                     CAM-ICU fica não avaliável, a dor vai por BPS ou CPOT, e o MRC não se aplica.</>
                  : rass <= RASS_NAO_RELATA_DOR
                  ? <>Em RASS {rass} o paciente <strong>não dá nota para a própria dor</strong>: use
                     BPS ou CPOT. O MRC também não se aplica.</>
                  : <>Paciente desperto o suficiente para as escalas que pedem colaboração — dor
                     0–10, MRC e as perguntas do aspecto 4 do CAM-ICU.</>}
              </div>
            </div>
          </div>

          {msg && <Nota cor={msg.erro ? NIVEL_COR.vermelho : NIVEL_COR.verde}>{msg.texto}</Nota>}

          <CamIcu rass={rass} onAplicar={aplicar} canEdit={canEdit} />

          <Sofa sb={sb} adm={adm} currentUser={currentUser} canEdit={canEdit} onGravado={carregar} />

          <div style={cx.card}>
            <div style={{ ...cx.rotulo, marginBottom: 10 }}>
              Escalas — gravam em <code>enf_escalas</code>, a mesma tabela da enfermaria
            </div>
            {ORDEM_ESCALAS_UTI.map(t => (
              <Escala key={t} tipo={t} onAplicar={aplicar} canEdit={canEdit} bloqueio={bloqueioDe(t)} />
            ))}
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4, lineHeight: 1.5 }}>
              Escala de UTI não é outra espécie de escala: é escala aplicada na UTI. Uma tabela
              própria faria a mesma pergunta ter duas respostas conforme o leito do paciente, e o
              prontuário é único (CFM 1.638/2002). Por isso Braden, RASS e BPS moram todos no
              mesmo lugar, e a enfermaria vê o que a UTI registrou.
            </div>
          </div>

          {adm.peso_kg == null && (
            <Nota cor={NIVEL_COR.laranja}>
              Este paciente não tem peso registrado. Não afeta as escalas, mas afeta a dose de
              infusão (µg/kg/min) e a diurese em mL/kg/h. Registre na aba <em>Admissão</em>.
            </Nota>
          )}
        </>
      )}
    </div>
  );
}
