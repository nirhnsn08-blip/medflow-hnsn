// ═══════════════════════════════════════════════════════════
// PASSAGEM DE PLANTÃO
//
// Uma passagem por TURNO, da unidade inteira — não uma por paciente. É
// assim que a passagem acontece de fato: a equipe que sai entrega os dez
// leitos de uma vez, e o que se diz de cada um é curto.
//
// ── 🔴 O QUE ESTA TELA FAZ E O CADERNO NÃO FAZ ──────────────
//
// Ela CARIMBA as pendências. No caderno, a enfermeira que sai escreve de
// memória o que ficou faltando; aqui o sistema junta sozinho — leito sem
// registro do dia, bundle não conforme, paciente em ventilação sem altura,
// RASS baixo sem escala de dor comportamental — e grava essa lista DENTRO
// da passagem, congelada no instante em que ela foi dada.
//
// Isso muda a conversa de dois jeitos:
//
//   1. O turno que entra recebe a lista e vai MARCANDO o que resolveu, em
//      vez de descobrir no dia seguinte que ninguém pegou.
//   2. A passagem do turno anterior fica sendo prova de quando o problema
//      apareceu. "O leito 4 está sem registro há três turnos" passa a ser
//      uma coisa que se lê, não uma coisa que se lembra.
//
// A observação é texto livre de propósito: o que preocupa a enfermeira às
// 19h não cabe em campo estruturado, e campo estruturado demais é campo
// que se preenche com "sem alterações".
//
// 🔴 A passagem é append-only e NÃO substitui registro clínico. É resumo
// de turno: a evolução, a prescrição e a checagem valem nas suas próprias
// tabelas.
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useCallback, useMemo } from "react";
import { carregarMapa, carregarPassagens, registrarPassagem } from "./dados.js";
import { TURNOS, turnoDe } from "./balanco.js";
import { DISPOSITIVOS, ORDEM_DISPOSITIVOS } from "./indicadores.js";
import { cx, AZUL, NIVEL_COR, Falha, Tag, Nota, dataHoraDe } from "./estilo.jsx";

export default function PlantaoView({ sb, currentUser, canEdit }) {
  const [mapa, setMapa] = useState({ leitos: [], incompleto: false });
  const [hist, setHist] = useState({ lista: [], incompleto: false });
  const [carregando, setCarregando] = useState(true);
  const [paraQuem, setParaQuem] = useState("");
  const [obs, setObs] = useState("");
  const [msg, setMsg] = useState(null);
  const [gravando, setGravando] = useState(false);

  const agora = useMemo(() => turnoDe(new Date().toISOString()), []);
  const turnoAtual = TURNOS.find(t => t.chave === agora.turno);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const [m, h] = await Promise.all([
      carregarMapa(sb).catch(() => ({ leitos: [], incompleto: true })),
      carregarPassagens(sb, { dias: 3 }).catch(() => ({ lista: [], incompleto: true })),
    ]);
    setMapa(m); setHist(h);
    setCarregando(false);
  }, [sb]);
  useEffect(() => { carregar(); }, [carregar]);

  const comAdmissao = useMemo(() => mapa.leitos.filter(l => l.admissao), [mapa.leitos]);

  // 🔴 A LISTA CARIMBADA. Sai das pendências que o mapa já calcula, uma
  // entrada por leito × pendência, e vai para o jsonb da passagem. Cada
  // uma nasce `feito: false` para que o turno que entra tenha o que marcar.
  const pendencias = useMemo(() => {
    const fora = [];
    for (const l of mapa.leitos) {
      for (const p of l.pendencias || []) {
        fora.push({
          leito: l.leito, prontuario: l.prontuario || null,
          iniciais: l.iniciais || null, texto: p.texto,
          grave: p.grave === true, feito: false,
        });
      }
    }
    return fora;
  }, [mapa.leitos]);

  const graves = pendencias.filter(p => p.grave);

  async function gravar() {
    setMsg(null);
    setGravando(true);
    const r = await registrarPassagem(sb, {
      dia: agora.diaPlantao, turno: agora.turno,
      para_quem: paraQuem || null,
      pendencias, observacao: obs || null,
    }, currentUser);
    setGravando(false);
    setMsg(r.ok ? { texto: "Passagem registrada com as pendências carimbadas." } : { erro: true, texto: r.motivo });
    if (r.ok) { setObs(""); setParaQuem(""); carregar(); }
  }

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
        <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0, flex: "1 1 300px" }}>
          O sistema junta as pendências sozinho e carimba a lista dentro da passagem. Escreva
          só o que ele não tem como saber.
        </p>
        <Tag cor={AZUL} forte>
          {turnoAtual?.rotulo || agora.turno} de{" "}
          {(agora.diaPlantao || "").split("-").reverse().join("/")}
        </Tag>
        <button onClick={carregar} disabled={carregando} style={cx.botaoVazio}>
          {carregando ? "Atualizando…" : "Atualizar"}
        </button>
      </div>

      <Falha quando={mapa.incompleto || hist.incompleto} oQue="os leitos ou as passagens anteriores" />

      {/* O quadro automático */}
      <div style={cx.card}>
        <div style={{ ...cx.rotulo, marginBottom: 8 }}>
          Quadro da unidade — lido das tabelas, sem ninguém redigitar
        </div>
        {comAdmissao.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.55 }}>
            {mapa.incompleto
              ? "Não deu para ler os leitos, então este quadro está vazio por falha de leitura, não por UTI vazia."
              : "Nenhuma admissão aberta na UTI no momento."}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={cx.tabela}>
              <thead>
                <tr>
                  <th style={cx.th}>Leito</th>
                  <th style={cx.th}>Paciente</th>
                  <th style={cx.th}>Dia</th>
                  <th style={cx.th}>Dispositivos</th>
                  <th style={cx.th}>RASS</th>
                  <th style={cx.th}>Infusões</th>
                </tr>
              </thead>
              <tbody>
                {comAdmissao.map(l => (
                  <tr key={l.leito}>
                    <td style={{ ...cx.td, fontWeight: 700, whiteSpace: "nowrap" }}>{l.leito}</td>
                    <td style={cx.td}>
                      {l.iniciais || "??"}
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{l.prontuario}</div>
                    </td>
                    <td style={cx.td}>{l.diasDeUti == null ? "—" : `${l.diasDeUti}º`}</td>
                    <td style={cx.td}>
                      <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                        {!l.dia
                          ? <Tag cor="vermelho" titulo="Sem registro diário hoje — vira dia cego">dia cego</Tag>
                          : ORDEM_DISPOSITIVOS.filter(k => l.dia[k] === true).length
                          ? ORDEM_DISPOSITIVOS.filter(k => l.dia[k] === true)
                              .map(k => <Tag key={k} cor="laranja">{DISPOSITIVOS[k].sigla}</Tag>)
                          : <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>nenhum</span>}
                      </div>
                    </td>
                    <td style={cx.td}>
                      {l.escalas?.rass?.score == null
                        ? <span style={{ color: "var(--text-muted)" }}>—</span>
                        : <strong>{l.escalas.rass.score > 0 ? `+${l.escalas.rass.score}` : l.escalas.rass.score}</strong>}
                    </td>
                    <td style={{ ...cx.td, fontSize: 11.5 }}>
                      {!l.infusoes?.length
                        ? <span style={{ color: "var(--text-muted)" }}>—</span>
                        : l.infusoes.map(i => <div key={i.id}>{i.droga}</div>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 🔴 AS PENDÊNCIAS QUE VÃO SER CARIMBADAS */}
      <div style={{
        ...cx.card,
        borderColor: graves.length ? `color-mix(in srgb, ${NIVEL_COR.vermelho} 40%, var(--border))` : undefined,
      }}>
        <div style={{ ...cx.rotulo, marginBottom: 8 }}>
          Pendências que vão dentro desta passagem — {pendencias.length}
          {graves.length > 0 && (
            <span style={{ color: NIVEL_COR.vermelho }}> · {graves.length} grave(s)</span>
          )}
        </div>
        {pendencias.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.55 }}>
            {comAdmissao.length === 0
              ? "Sem paciente na UTI, não há pendência a carimbar — e isto não diz que a unidade está em ordem."
              : "Nenhuma pendência aberta nos leitos lidos agora."}
          </div>
        ) : (
          <>
            <table style={cx.tabela}>
              <thead>
                <tr>
                  <th style={cx.th}>Leito</th>
                  <th style={cx.th}>Paciente</th>
                  <th style={cx.th}>O que ficou</th>
                </tr>
              </thead>
              <tbody>
                {pendencias.map((p, idx) => (
                  <tr key={idx}>
                    <td style={{ ...cx.td, fontWeight: 600, whiteSpace: "nowrap" }}>{p.leito}</td>
                    <td style={{ ...cx.td, fontSize: 11.5, color: "var(--text-muted)" }}>
                      {p.iniciais || "?"}{p.prontuario ? ` · ${p.prontuario}` : ""}
                    </td>
                    <td style={{ ...cx.td, color: p.grave ? NIVEL_COR.vermelho : undefined }}>
                      {p.grave && <Tag cor="vermelho">grave</Tag>}{" "}{p.texto}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 9, lineHeight: 1.5 }}>
              Esta lista é <strong>congelada</strong> dentro da passagem, com a hora. É o que
              transforma &ldquo;o leito 4 está sem registro há três turnos&rdquo; numa coisa que
              se <em>lê</em>, em vez de uma coisa que alguém tem de lembrar.
            </div>
          </>
        )}
      </div>

      {/* Registrar */}
      <div style={{ ...cx.card, borderColor: `color-mix(in srgb, ${AZUL} 35%, var(--border))` }}>
        <div style={{ ...cx.rotulo, marginBottom: 10 }}>
          Passar o {turnoAtual?.rotulo?.toLowerCase() || agora.turno}
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "0 1 200px" }}>
            <span style={cx.rotulo}>Quem sai</span>
            <input value={currentUser?.nome || currentUser?.name || "—"} disabled
                   style={{ ...cx.input, opacity: 0.7 }} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 200px" }}>
            <span style={cx.rotulo}>Quem recebe</span>
            <input value={paraQuem} onChange={e => setParaQuem(e.target.value)}
                   placeholder="nome de quem assume o plantão" style={cx.input} />
          </label>
        </div>
        <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
          <span style={cx.rotulo}>O que o próximo plantão precisa saber</span>
          <textarea value={obs} onChange={e => setObs(e.target.value)} rows={4}
                    placeholder="O que preocupa, o que foi combinado, o que vigiar. Ex.: UTI-03 em desmame de noradrenalina, se a PAM cair abaixo de 65 reavaliar volume antes de subir a dose."
                    style={{ ...cx.input, resize: "vertical", lineHeight: 1.55 }} />
        </label>
        <button type="button" onClick={gravar} disabled={gravando || !canEdit}
                style={{ ...cx.botao, opacity: gravando || !canEdit ? 0.55 : 1 }}>
          {gravando ? "Registrando…" : `Registrar a passagem com as ${pendencias.length} pendência(s)`}
        </button>
        {!canEdit && (
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 8 }}>
            Seu perfil tem a UTI em leitura.
          </div>
        )}
        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 10, lineHeight: 1.5 }}>
          🔴 A passagem é <strong>append-only</strong> e <strong>não substitui registro
          clínico</strong>. A evolução, a prescrição e a checagem valem nas suas próprias
          tabelas; aqui fica o resumo do turno, com a lista de pendências do instante em que
          ele foi passado.
        </div>
      </div>

      {msg && <Nota cor={msg.erro ? NIVEL_COR.vermelho : NIVEL_COR.verde}>{msg.texto}</Nota>}

      {/* Passagens anteriores */}
      <div style={cx.card}>
        <div style={{ ...cx.rotulo, marginBottom: 8 }}>
          Passagens dos últimos 3 dias — {hist.lista.length}
        </div>
        {hist.lista.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
            {hist.incompleto
              ? "Não deu para ler as passagens anteriores."
              : "Nenhuma passagem registrada na janela de 3 dias."}
          </div>
        ) : (
          <div style={{ maxHeight: 430, overflowY: "auto" }}>
            {hist.lista.map(p => {
              const pend = Array.isArray(p.pendencias) ? p.pendencias : [];
              const gr = pend.filter(x => x.grave);
              return (
                <div key={p.id} style={{
                  border: "1px solid var(--border)", borderRadius: 10,
                  padding: "10px 12px", marginBottom: 8,
                }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap", marginBottom: 6 }}>
                    <Tag cor={AZUL}>{TURNOS.find(t => t.chave === p.turno)?.rotulo || p.turno}</Tag>
                    <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {String(p.dia || "").split("-").reverse().join("/")}
                    </span>
                    {pend.length > 0 && (
                      <Tag cor={gr.length ? "vermelho" : "amarelo"}>
                        {pend.length} pendência(s){gr.length ? `, ${gr.length} grave(s)` : ""}
                      </Tag>
                    )}
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)", marginLeft: "auto" }}>
                      {p.de_quem || p.profissional_nome || "—"}
                      {p.para_quem ? ` → ${p.para_quem}` : ""} · {dataHoraDe(p.passado_em)}
                    </span>
                  </div>
                  {p.observacao && (
                    <div style={{ fontSize: 12.5, lineHeight: 1.55, marginBottom: pend.length ? 7 : 0, whiteSpace: "pre-wrap" }}>
                      {p.observacao}
                    </div>
                  )}
                  {pend.length > 0 && (
                    <div style={{ fontSize: 11.5, lineHeight: 1.5 }}>
                      {pend.map((x, i) => (
                        <div key={i} style={{ color: x.grave ? NIVEL_COR.vermelho : "var(--text-muted)" }}>
                          <strong>{x.leito}</strong> — {x.texto}
                          {x.feito ? " ✓" : ""}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
