// ═══════════════════════════════════════════════════════════
// VENTILAÇÃO MECÂNICA E DESMAME
//
// O que esta tela faz e a planilha de parâmetros não faz: ela DIVIDE o
// volume corrente pelo peso predito, na hora, e pinta o resultado.
//
// 🔴 Guardar "VC 450 mL" está certo e não informa nada. 450 mL é 6,0 mL/kg
// num homem de 1,80 m — protetor — e 9,4 mL/kg numa mulher de 1,55 m —
// agressivo. O ventilador mostra mililitros; a decisão é por quilo de peso
// PREDITO, que vem da ALTURA, porque o pulmão não engorda.
//
// Também calcula a pressão de distensão (Pplatô − PEEP), que é o parâmetro
// ventilatório mais associado a mortalidade na SDRA e que quase nenhum
// prontuário registra, e o índice de Tobin para o desmame.
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useCallback, useMemo } from "react";
import { carregarMapa, carregarVentilacao, lancarVentilacao } from "./dados.js";
import { MODOS, lerVentilacao, CRITERIOS_TRE, elegivelParaTre, pesoPredito } from "./ventilacao.js";
import { cx, AZUL, NIVEL_COR, Falha, Metrica, Tag, Nota, fmtNum, dataHoraDe } from "./estilo.jsx";

const CAMPOS = [
  ["fio2", "FiO₂", "0,21–1,0 ou 21–100"],
  ["peep", "PEEP", "cmH₂O"],
  ["volume_corrente", "Volume corrente", "mL"],
  ["fr", "FR", "/min"],
  ["pressao_suporte", "Pressão de suporte", "cmH₂O"],
  ["ppico", "P pico", "cmH₂O"],
  ["pplato", "P platô", "cmH₂O"],
  ["cuff_cmh2o", "Pressão do cuff", "20–30 cmH₂O"],
  ["pao2", "PaO₂", "mmHg"],
  ["paco2", "PaCO₂", "mmHg"],
  ["ph", "pH", ""],
  ["bicarbonato", "HCO₃⁻", "mEq/L"],
  ["lactato", "Lactato", "mmol/L"],
];

export default function VentilacaoView({ sb, currentUser, canEdit, leitoInicial }) {
  const [mapa, setMapa] = useState({ leitos: [], incompleto: false });
  const [sel, setSel] = useState(leitoInicial?.admissao?.id ?? null);
  const [hist, setHist] = useState({ registros: [], ultimo: null, incompleto: false });
  const [carregando, setCarregando] = useState(true);
  const [f, setF] = useState({ modo: "" });
  const [tre, setTre] = useState({});
  const [msg, setMsg] = useState(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const m = await carregarMapa(sb).catch(() => ({ leitos: [], incompleto: true }));
    setMapa(m);
    const comAdm = m.leitos.filter(l => l.admissao);
    const alvo = sel ?? comAdm[0]?.admissao?.id ?? null;
    if (alvo !== sel) setSel(alvo);
    if (alvo != null) setHist(await carregarVentilacao(sb, alvo).catch(() => ({ registros: [], ultimo: null, incompleto: true })));
    setCarregando(false);
  }, [sb, sel]);
  useEffect(() => { carregar(); }, [carregar]);

  const leito = mapa.leitos.find(l => l.admissao?.id === sel) || null;
  const adm = leito?.admissao || null;
  const pp = useMemo(() => pesoPredito(adm?.altura_cm, adm?.sexo), [adm]);

  // O que está sendo DIGITADO, lido pelo motor em tempo real.
  const previa = useMemo(
    () => lerVentilacao(f, { altura_cm: adm?.altura_cm, sexo: adm?.sexo }),
    [f, adm],
  );
  const atual = useMemo(
    () => (hist.ultimo ? lerVentilacao(hist.ultimo, { altura_cm: adm?.altura_cm, sexo: adm?.sexo }) : null),
    [hist.ultimo, adm],
  );
  const elegivel = useMemo(() => elegivelParaTre(tre), [tre]);

  async function gravar() {
    setMsg(null);
    const r = await lancarVentilacao(sb, { ...f, admissao_id: adm.id, prontuario: adm.prontuario }, currentUser);
    setMsg(r.ok ? { texto: "Registro de ventilação gravado." } : { erro: true, texto: r.motivo });
    if (r.ok) { setF({ modo: "" }); setHist(await carregarVentilacao(sb, adm.id).catch(() => hist)); }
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

      <Falha quando={mapa.incompleto || hist.incompleto} oQue="os leitos ou os registros de ventilação" />

      {!adm ? <Nota>Escolha um paciente com admissão aberta na UTI.</Nota> : (
        <>
          {/* 🔴 SEM ALTURA NÃO HÁ PESO PREDITO, E SEM PESO PREDITO NÃO HÁ
              COMO DIZER SE A VENTILAÇÃO É PROTETORA. */}
          {pp.valor == null ? (
            <Nota cor={NIVEL_COR.vermelho}>
              <strong>Sem peso predito para este paciente.</strong> {pp.porQue}
              <br />
              Enquanto faltar, o volume corrente aparece em mililitros e{" "}
              <strong>o sistema não consegue dizer se ele é protetor</strong> — 450 mL é 6,0 mL/kg
              num homem de 1,80 m e 9,4 mL/kg numa mulher de 1,55 m. Registre altura e sexo na
              aba <em>Admissão</em>.
            </Nota>
          ) : (
            <Nota cor={AZUL}>
              Peso predito <strong>{fmtNum(pp.valor, 1)} kg</strong> ({adm.altura_cm} cm,{" "}
              {adm.sexo === "M" ? "masculino" : "feminino"}). Meta protetora de 6 mL/kg ={" "}
              <strong>{Math.round(pp.valor * 6)} mL</strong>; limite de 8 mL/kg ={" "}
              {Math.round(pp.valor * 8)} mL. O peso da balança ({adm.peso_kg ? `${fmtNum(adm.peso_kg, 1)} kg` : "não informado"}){" "}
              <strong>não</strong> entra nesta conta.
            </Nota>
          )}

          {/* O que está valendo agora */}
          {atual && (
            <div style={cx.card}>
              <div style={{ ...cx.rotulo, marginBottom: 8 }}>
                Em curso — último registro de {dataHoraDe(hist.ultimo.aferido_em)}
              </div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <Metrica label="Modo" valor={atual.modo?.rotulo?.split(" — ")[0] || "—"} largura={130} />
                <Metrica label="VC por kg predito" valor={atual.vcPorKg.valor == null ? null : `${fmtNum(atual.vcPorKg.valor, 1)} mL/kg`}
                         cor={atual.vcPorKg.nivel ? NIVEL_COR[atual.vcPorKg.nivel] : undefined}
                         sub={atual.vcPorKg.porQue} largura={190} />
                <Metrica label="Pressão de distensão" valor={atual.distensao.valor == null ? null : `${fmtNum(atual.distensao.valor, 1)} cmH₂O`}
                         cor={atual.distensao.nivel ? NIVEL_COR[atual.distensao.nivel] : undefined}
                         sub={atual.distensao.porQue} largura={200} />
                <Metrica label="Complacência" valor={atual.complacencia.valor == null ? null : `${fmtNum(atual.complacencia.valor, 1)} mL/cmH₂O`}
                         cor={atual.complacencia.nivel ? NIVEL_COR[atual.complacencia.nivel] : undefined}
                         sub={atual.complacencia.porQue} largura={190} />
                <Metrica label="Relação P/F" valor={atual.pf.valor}
                         cor={atual.pf.nivel ? NIVEL_COR[atual.pf.nivel] : undefined}
                         sub={atual.pf.classificacao ? `${atual.pf.classificacao} · ${atual.pf.porQue}` : atual.pf.porQue} largura={180} />
                <Metrica label="Índice de Tobin" valor={atual.tobin.valor}
                         cor={atual.tobin.nivel ? NIVEL_COR[atual.tobin.nivel] : undefined}
                         sub={atual.tobin.porQue} largura={190} />
              </div>
              {hist.ultimo.cuff_cmh2o != null && (hist.ultimo.cuff_cmh2o < 20 || hist.ultimo.cuff_cmh2o > 30) && (
                <Nota cor={NIVEL_COR.laranja}>
                  Pressão do cuff em <strong>{fmtNum(hist.ultimo.cuff_cmh2o, 0)} cmH₂O</strong>, fora
                  da faixa de 20–30 do bundle de PAV. Abaixo de 20 há microaspiração; acima de 30,
                  isquemia da mucosa traqueal.
                </Nota>
              )}
            </div>
          )}

          {/* Lançar */}
          <div style={cx.card}>
            <div style={{ ...cx.rotulo, marginBottom: 10 }}>Lançar parâmetros</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 220px" }}>
                <span style={cx.rotulo}>Modo</span>
                <select value={f.modo} onChange={e => setF({ ...f, modo: e.target.value })} style={cx.input}>
                  <option value="">— escolha —</option>
                  {MODOS.map(m => <option key={m.chave} value={m.chave}>{m.rotulo}</option>)}
                </select>
              </label>
              {CAMPOS.map(([k, label, dica]) => (
                <label key={k} style={{ display: "flex", flexDirection: "column", gap: 3, flex: "0 1 130px" }}>
                  <span style={cx.rotulo}>{label}</span>
                  <input value={f[k] ?? ""} inputMode="decimal" placeholder={dica}
                         onChange={e => setF({ ...f, [k]: e.target.value })}
                         style={{ ...cx.input, fontSize: 12.5 }} />
                </label>
              ))}
            </div>

            {/* Prévia em tempo real do que está sendo digitado */}
            {(f.volume_corrente || f.pplato || f.pao2) && (
              <div style={{
                border: `1px solid color-mix(in srgb, ${AZUL} 30%, var(--border))`,
                borderRadius: 10, padding: "10px 12px", marginBottom: 10,
                display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center",
              }}>
                <span style={cx.rotulo}>O que isto significa</span>
                {previa.vcPorKg.valor != null
                  ? <Tag cor={previa.vcPorKg.nivel} titulo={previa.vcPorKg.porQue}>
                      VC {fmtNum(previa.vcPorKg.valor, 1)} mL/kg — {previa.vcPorKg.classificacao}
                    </Tag>
                  : f.volume_corrente ? <Tag cor="amarelo" titulo={previa.vcPorKg.porQue}>VC/kg indisponível</Tag> : null}
                {previa.distensao.valor != null && (
                  <Tag cor={previa.distensao.nivel} titulo={previa.distensao.porQue}>ΔP {fmtNum(previa.distensao.valor, 1)} cmH₂O</Tag>
                )}
                {previa.pf.valor != null && (
                  <Tag cor={previa.pf.nivel} titulo={previa.pf.porQue}>
                    P/F {previa.pf.valor}{previa.pf.classificacao ? ` — ${previa.pf.classificacao}` : ""}
                  </Tag>
                )}
                {previa.tobin.valor != null && (
                  <Tag cor={previa.tobin.nivel} titulo={previa.tobin.porQue}>Tobin {previa.tobin.valor}</Tag>
                )}
                {previa.vcPorKg.sugestao6 != null && (
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    meta protetora: {previa.vcPorKg.sugestao6} mL
                  </span>
                )}
              </div>
            )}

            <button type="button" onClick={gravar} disabled={!canEdit} style={{ ...cx.botao, opacity: canEdit ? 1 : 0.55 }}>
              Gravar
            </button>
            {!canEdit && <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 8 }}>Seu perfil tem a UTI em leitura.</div>}
            {msg && <div style={{ fontSize: 12.5, color: msg.erro ? NIVEL_COR.vermelho : NIVEL_COR.verde, marginTop: 8 }}>{msg.texto}</div>}
          </div>

          {/* Teste de respiração espontânea */}
          <div style={cx.card}>
            <div style={{ ...cx.rotulo, marginBottom: 8 }}>Elegibilidade ao teste de respiração espontânea</div>
            {CRITERIOS_TRE.map(c => {
              const v = tre[c.chave];
              return (
                <div key={c.chave} style={{ display: "flex", gap: 9, alignItems: "center", marginBottom: 5, flexWrap: "wrap" }}>
                  <div style={{ display: "inline-flex", gap: 3 }}>
                    {[[true, "Sim", "verde"], [false, "Não", "vermelho"]].map(([val, rot, cor]) => {
                      const on = v === val;
                      const cc = NIVEL_COR[cor];
                      return (
                        <button key={String(val)} type="button"
                                onClick={() => setTre({ ...tre, [c.chave]: on ? undefined : val })}
                                style={{
                                  border: `1px solid ${on ? cc : "var(--border)"}`,
                                  background: on ? `color-mix(in srgb, ${cc} 20%, transparent)` : "transparent",
                                  color: on ? cc : "var(--text-3)", fontWeight: on ? 700 : 500,
                                  fontSize: 11.5, fontFamily: "inherit", borderRadius: 7, padding: "4px 10px", cursor: "pointer", minWidth: 42,
                                }}>{rot}</button>
                      );
                    })}
                  </div>
                  <span style={{ fontSize: 12, color: v == null ? "var(--text-3)" : "var(--text-2)" }}>{c.rotulo}</span>
                </div>
              );
            })}
            <div style={{ marginTop: 10 }}>
              {elegivel.elegivel === true
                ? <Tag cor="verde" forte>elegível ao TRE</Tag>
                : elegivel.elegivel === false
                ? <Tag cor="vermelho" forte>não elegível</Tag>
                : <Tag cor="amarelo">faltam {elegivel.pendentes.length} critério(s)</Tag>}
              <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 7, lineHeight: 1.55 }}>{elegivel.porQue}</div>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 10, lineHeight: 1.5 }}>
              🔴 <strong>&ldquo;Nada reprovou ainda&rdquo; não é &ldquo;está elegível&rdquo;.</strong>{" "}
              Critério em branco é critério pendente, e o resultado fica num terceiro estado —
              nem aprovado, nem reprovado. É o que impede que um checklist pela metade autorize
              uma extubação.
            </div>
          </div>

          {/* Histórico */}
          {hist.registros.length > 1 && (
            <div style={cx.card}>
              <div style={{ ...cx.rotulo, marginBottom: 8 }}>Histórico — {hist.registros.length} registro(s)</div>
              <div style={{ maxHeight: 300, overflowY: "auto" }}>
                <table style={cx.tabela}>
                  <thead>
                    <tr>
                      <th style={cx.th}>Quando</th>
                      <th style={cx.th}>Modo</th>
                      <th style={{ ...cx.th, textAlign: "right" }}>VC/kg</th>
                      <th style={{ ...cx.th, textAlign: "right" }}>PEEP</th>
                      <th style={{ ...cx.th, textAlign: "right" }}>ΔP</th>
                      <th style={{ ...cx.th, textAlign: "right" }}>P/F</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hist.registros.map(r => {
                      const l = lerVentilacao(r, { altura_cm: adm.altura_cm, sexo: adm.sexo });
                      return (
                        <tr key={r.id}>
                          <td style={{ ...cx.td, fontSize: 12, whiteSpace: "nowrap" }}>{dataHoraDe(r.aferido_em)}</td>
                          <td style={cx.td}>{r.modo ? r.modo.toUpperCase() : "—"}</td>
                          <td style={{ ...cx.td, textAlign: "right", color: l.vcPorKg.nivel ? NIVEL_COR[l.vcPorKg.nivel] : undefined, fontWeight: 600 }}>
                            {l.vcPorKg.valor == null ? "—" : fmtNum(l.vcPorKg.valor, 1)}
                          </td>
                          <td style={{ ...cx.td, textAlign: "right" }}>{r.peep ?? "—"}</td>
                          <td style={{ ...cx.td, textAlign: "right", color: l.distensao.nivel ? NIVEL_COR[l.distensao.nivel] : undefined }}>
                            {l.distensao.valor == null ? "—" : fmtNum(l.distensao.valor, 0)}
                          </td>
                          <td style={{ ...cx.td, textAlign: "right" }}>{l.pf.valor ?? "—"}</td>
                        </tr>
                      );
                    })}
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
