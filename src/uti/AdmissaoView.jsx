// ═══════════════════════════════════════════════════════════
// ADMISSÃO E ALTA DA UTI
//
// A passagem pela UTI é contada SEPARADAMENTE da internação: o paciente tem
// um episódio no PEP e pode ter várias passagens pela UTI dentro dele (sobe
// para a enfermaria, piora, volta). A reinternação em 24 h — indicador da
// IN 4/2010 — só existe se essas passagens forem contadas uma por uma.
//
// ── 🔴 POR QUE A ALTURA E O SEXO SÃO COBRADOS AQUI ──────────
//
// Não é cadastro. O volume corrente protetor é 6 mL/kg de PESO PREDITO, e
// o peso predito sai da ALTURA e do sexo — não da balança. Um paciente de
// 1,60 m e 120 kg tem pulmão de 1,60 m: 6 mL/kg são 314 mL, e quem usa o
// peso real prescreve 720 mL. Mais que o dobro, com lesão induzida pelo
// ventilador e mortalidade associada.
//
// Então a tela avisa, na hora da admissão, que sem altura a UTI não vai
// conseguir dizer se a ventilação está protetora. É o momento em que
// alguém está olhando o paciente e pode medir.
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useCallback } from "react";
import { carregarMapa, admitir, darAltaDaUti, SETOR_UTI } from "./dados.js";
import { pesoPredito } from "./ventilacao.js";
import { registrarSaps3 } from "./gravidade.js";
import { cx, NIVEL_COR, Falha, Tag, Nota, fmtNum, dataHoraDe } from "./estilo.jsx";

const PROCEDENCIAS = [
  { v: "ps", l: "Pronto-Socorro" },
  { v: "centro_cirurgico", l: "Centro cirúrgico" },
  { v: "enfermaria", l: "Enfermaria / apartamento" },
  { v: "maternidade", l: "Maternidade" },
  { v: "outro_hospital", l: "Outro hospital" },
];
const DESFECHOS = [
  { v: "alta", l: "Alta da UTI (para enfermaria/apartamento)" },
  { v: "obito", l: "Óbito" },
  { v: "transferencia_externa", l: "Transferência para outro hospital" },
];

export default function AdmissaoView({ sb, currentUser, canEdit }) {
  const [mapa, setMapa] = useState({ leitos: [], admSemLeito: [], incompleto: false });
  const [carregando, setCarregando] = useState(true);
  const [msg, setMsg] = useState(null);

  const [f, setF] = useState({
    prontuario: "", iniciais: "", leito: "", procedencia: "ps", motivo: "",
    peso_kg: "", altura_cm: "", sexo: "", saps3: "", observacao: "",
  });

  const [alta, setAlta] = useState({ id: null, desfecho: "alta", destino: "", observacao: "" });

  const carregar = useCallback(async () => {
    setCarregando(true);
    const m = await carregarMapa(sb).catch(() => ({ leitos: [], admSemLeito: [], incompleto: true }));
    setMapa(m);
    setCarregando(false);
  }, [sb]);
  useEffect(() => { carregar(); }, [carregar]);

  const livres = mapa.leitos.filter(l => l.status !== "interditado" && !l.admissao);
  const internados = mapa.leitos.filter(l => l.admissao);
  const semAdmissao = mapa.leitos.filter(l => l.semAdmissao);

  const pp = pesoPredito(f.altura_cm, f.sexo);
  const saps = registrarSaps3(f.saps3);

  async function gravarAdmissao() {
    setMsg(null);
    const r = await admitir(sb, f, currentUser);
    if (!r.ok) { setMsg({ erro: true, texto: r.motivo }); return; }
    setMsg({ texto: `Admissão registrada: ${f.iniciais || f.prontuario}${f.leito ? ` no ${f.leito}` : ""}.` });
    setF({ prontuario: "", iniciais: "", leito: "", procedencia: "ps", motivo: "", peso_kg: "", altura_cm: "", sexo: "", saps3: "", observacao: "" });
    carregar();
  }

  async function gravarAlta() {
    setMsg(null);
    const r = await darAltaDaUti(sb, alta.id, alta, currentUser);
    if (!r.ok) { setMsg({ erro: true, texto: r.motivo }); return; }
    setMsg({ texto: "Alta da UTI registrada." });
    setAlta({ id: null, desfecho: "alta", destino: "", observacao: "" });
    carregar();
  }

  const campo = (chave, label, extra = {}) => (
    <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: extra.flex || "1 1 150px" }}>
      <span style={cx.rotulo}>{label}</span>
      <input value={f[chave]} onChange={e => setF({ ...f, [chave]: e.target.value })}
             placeholder={extra.placeholder} inputMode={extra.inputMode} style={cx.input} />
    </label>
  );

  return (
    <div>
      <p style={{ color: "var(--text-muted)", fontSize: 13, marginTop: 0, marginBottom: 14 }}>
        Cada passagem pela UTI é contada em separado — é o que faz a reinternação em 24 h
        existir como indicador.
      </p>

      <Falha quando={mapa.incompleto} oQue="os leitos ou as admissões" />

      {semAdmissao.length > 0 && (
        <Nota cor={NIVEL_COR.vermelho}>
          <strong>{semAdmissao.length} leito(s) ocupado(s) sem admissão aqui:</strong>{" "}
          {semAdmissao.map(l => `${l.leito} (${l.iniciais || "?"} · ${l.prontuario})`).join(", ")}.
          Admita-os abaixo — o botão <em>Usar</em> preenche prontuário, iniciais e leito.
          Enquanto não forem admitidos, não geram dispositivo-dia nem entram em indicador algum.
        </Nota>
      )}

      {/* ADMITIR */}
      <div style={cx.card}>
        <div style={{ ...cx.rotulo, marginBottom: 10 }}>Admitir na UTI</div>

        {semAdmissao.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
            {semAdmissao.map(l => (
              <button key={l.leito} type="button" onClick={() => setF({
                ...f, prontuario: l.prontuario || "", iniciais: l.iniciais || "", leito: l.leito,
              })} style={{ ...cx.botaoVazio, fontSize: 11.5 }}>
                Usar {l.leito} · {l.iniciais || "?"}
              </button>
            ))}
          </div>
        )}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
          {campo("prontuario", "Prontuário *", { placeholder: "obrigatório", flex: "1 1 130px" })}
          {campo("iniciais", "Iniciais", { placeholder: "M.S.N.", flex: "1 1 110px" })}
          <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 130px" }}>
            <span style={cx.rotulo}>Leito</span>
            <select value={f.leito} onChange={e => setF({ ...f, leito: e.target.value })} style={cx.input}>
              <option value="">— sem leito —</option>
              {mapa.leitos.map(l => (
                <option key={l.leito} value={l.leito}>
                  {l.leito}{l.admissao ? " (ocupado)" : l.status === "interditado" ? " (interditado)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 160px" }}>
            <span style={cx.rotulo}>Procedência</span>
            <select value={f.procedencia} onChange={e => setF({ ...f, procedencia: e.target.value })} style={cx.input}>
              {PROCEDENCIAS.map(p => <option key={p.v} value={p.v}>{p.l}</option>)}
            </select>
          </label>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
          {campo("motivo", "Motivo da admissão", { placeholder: "ex.: choque séptico de foco pulmonar", flex: "1 1 320px" })}
        </div>

        {/* 🔴 O bloco que decide a ventilação protetora */}
        <div style={{
          border: `1px solid color-mix(in srgb, ${NIVEL_COR.laranja} 30%, var(--border))`,
          borderRadius: 10, padding: "11px 13px", marginBottom: 10,
        }}>
          <div style={{ ...cx.rotulo, marginBottom: 7, color: NIVEL_COR.laranja }}>
            Medidas que o módulo precisa — não é cadastro
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            {campo("peso_kg", "Peso (kg)", { placeholder: "70", inputMode: "decimal", flex: "0 1 110px" })}
            {campo("altura_cm", "Altura (cm)", { placeholder: "170", inputMode: "numeric", flex: "0 1 110px" })}
            <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "0 1 130px" }}>
              <span style={cx.rotulo}>Sexo</span>
              <select value={f.sexo} onChange={e => setF({ ...f, sexo: e.target.value })} style={cx.input}>
                <option value="">— informe —</option>
                <option value="M">Masculino</option>
                <option value="F">Feminino</option>
              </select>
            </label>
            <div style={{ flex: "1 1 220px", fontSize: 11.5, lineHeight: 1.5 }}>
              {pp.valor != null ? (
                <>
                  <Tag cor="verde">peso predito {fmtNum(pp.valor, 1)} kg</Tag>
                  <div style={{ color: "var(--text-muted)", marginTop: 4 }}>
                    Ventilação protetora (6 mL/kg) = <strong>{Math.round(pp.valor * 6)} mL</strong> de
                    volume corrente. Limite de 8 mL/kg = {Math.round(pp.valor * 8)} mL.
                  </div>
                </>
              ) : (
                <>
                  <Tag cor="laranja">peso predito indisponível</Tag>
                  <div style={{ color: "var(--text-muted)", marginTop: 4 }}>{pp.porQue}</div>
                </>
              )}
            </div>
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 8, lineHeight: 1.5 }}>
            O peso vai para a dose de infusão contínua (µg/kg/min) e para a diurese em mL/kg/h.
            A <strong>altura e o sexo</strong> vão para o peso predito, que é o que decide se o
            volume corrente é protetor — o pulmão não engorda, então 6 mL/kg nunca usa o peso da
            balança.
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 10 }}>
          {campo("saps3", "SAPS 3 na admissão", { placeholder: "16–217", inputMode: "numeric", flex: "0 1 150px" })}
          <div style={{ flex: "1 1 260px", fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.5 }}>
            {f.saps3 && !saps.valido
              ? <span style={{ color: NIVEL_COR.vermelho }}>{saps.porQue}</span>
              : <>Índice de gravidade exigido pela RDC 7/2010, art. 48. É <strong>registrado</strong>,
                 não calculado aqui — e a <em>probabilidade de óbito</em> não é derivada dele
                 (a equação regional precisa ser conferida no artigo original).</>}
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          {campo("observacao", "Observação", { flex: "1 1 300px" })}
          <button type="button" onClick={gravarAdmissao} disabled={!canEdit || !f.prontuario}
                  style={{ ...cx.botao, opacity: !canEdit || !f.prontuario ? 0.55 : 1 }}>
            Admitir
          </button>
        </div>
        {!canEdit && <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 8 }}>Seu perfil tem a UTI em leitura.</div>}
      </div>

      {msg && (
        <Nota cor={msg.erro ? NIVEL_COR.vermelho : NIVEL_COR.verde}>{msg.texto}</Nota>
      )}

      {/* QUEM ESTÁ INTERNADO, E DAR ALTA */}
      <div style={cx.card}>
        <div style={{ ...cx.rotulo, marginBottom: 8 }}>
          Internados na UTI — {carregando ? "…" : internados.length} de {mapa.leitos.length} leitos
          {livres.length > 0 && <span style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0, color: "var(--text-muted)" }}>
            {" "}· livres: {livres.map(l => l.leito).join(", ")}
          </span>}
        </div>
        {internados.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
            Nenhuma admissão aberta. O setor <code>{SETOR_UTI}</code> tem {mapa.leitos.length} leito(s) cadastrado(s).
          </div>
        ) : (
          <table style={cx.tabela}>
            <thead>
              <tr>
                <th style={cx.th}>Leito</th>
                <th style={cx.th}>Paciente</th>
                <th style={cx.th}>Desde</th>
                <th style={cx.th}>Dia</th>
                <th style={cx.th}>Medidas</th>
                <th style={cx.th}></th>
              </tr>
            </thead>
            <tbody>
              {internados.map(l => (
                <tr key={l.leito}>
                  <td style={{ ...cx.td, fontWeight: 700 }}>{l.leito}</td>
                  <td style={cx.td}>
                    {l.iniciais || "??"} <span style={{ color: "var(--text-muted)", fontSize: 11.5 }}>· {l.prontuario}</span>
                    {l.admissao.motivo && <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>{l.admissao.motivo}</div>}
                  </td>
                  <td style={{ ...cx.td, fontSize: 12, whiteSpace: "nowrap" }}>{dataHoraDe(l.admissao.admissao_em)}</td>
                  <td style={cx.td}>{l.diasDeUti}º</td>
                  <td style={cx.td}>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {l.admissao.peso_kg ? <Tag cor="verde">{fmtNum(l.admissao.peso_kg, 1)} kg</Tag> : <Tag cor="laranja">sem peso</Tag>}
                      {l.admissao.altura_cm ? <Tag cor="verde">{l.admissao.altura_cm} cm</Tag> : <Tag cor="laranja">sem altura</Tag>}
                      {l.admissao.sexo ? <Tag cor="verde">{l.admissao.sexo}</Tag> : <Tag cor="laranja">sem sexo</Tag>}
                      {l.admissao.saps3 != null && <Tag cor="verde">SAPS 3 {l.admissao.saps3}</Tag>}
                    </div>
                  </td>
                  <td style={cx.td}>
                    <button type="button" disabled={!canEdit}
                            onClick={() => setAlta({ id: l.admissao.id, desfecho: "alta", destino: "", observacao: "" })}
                            style={{ ...cx.botaoVazio, opacity: canEdit ? 1 : 0.5 }}>
                      Dar alta
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* DAR ALTA */}
      {alta.id != null && (
        <div style={{ ...cx.card, borderColor: `color-mix(in srgb, ${NIVEL_COR.laranja} 40%, var(--border))` }}>
          <div style={{ ...cx.rotulo, marginBottom: 10 }}>Registrar a saída da UTI</div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 280px" }}>
              <span style={cx.rotulo}>Desfecho *</span>
              <select value={alta.desfecho} onChange={e => setAlta({ ...alta, desfecho: e.target.value })} style={cx.input}>
                {DESFECHOS.map(d => <option key={d.v} value={d.v}>{d.l}</option>)}
              </select>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 160px" }}>
              <span style={cx.rotulo}>Destino</span>
              <input value={alta.destino} onChange={e => setAlta({ ...alta, destino: e.target.value })}
                     placeholder="ex.: Clínica médica" style={cx.input} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 200px" }}>
              <span style={cx.rotulo}>Observação</span>
              <input value={alta.observacao} onChange={e => setAlta({ ...alta, observacao: e.target.value })} style={cx.input} />
            </label>
            <button type="button" onClick={gravarAlta} style={cx.botao}>Registrar a saída</button>
            <button type="button" onClick={() => setAlta({ id: null, desfecho: "alta", destino: "", observacao: "" })}
                    style={cx.botaoVazio}>Cancelar</button>
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 9, lineHeight: 1.5 }}>
            O desfecho é obrigatório porque a <strong>taxa de mortalidade absoluta</strong> sai
            dele: óbitos sobre saídas. E a alta <strong>fecha o paciente-dia</strong> — o dia da
            alta não conta, e enquanto a admissão ficar aberta o paciente segue contando todo dia.
          </div>
        </div>
      )}
    </div>
  );
}
