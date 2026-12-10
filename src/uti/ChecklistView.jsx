// ═══════════════════════════════════════════════════════════
// CHECKLIST DO DIA — a tela operacional da UTI
//
// É aqui que o módulo é usado de verdade, todo dia, por quem está de
// plantão. Tudo o mais no módulo (indicador, bundle, dispositivo-dia) sai
// desta tela — e por isso ela tem um único objetivo de desenho: FECHAR DEZ
// LEITOS SEM ROLAR SETENTA PERGUNTAS.
//
// ── COMO ELA CONSEGUE ISSO ──────────────────────────────────
//
// 1. A PERGUNTA DOS DISPOSITIVOS VEM PRIMEIRO, e são três cliques. Não é
//    por importância: é porque ela DECIDE QUAIS BUNDLES EXISTEM. Paciente
//    extubado, sem central e sem sonda não vê o bundle de PAV, nem o de
//    CVC, nem o de ITU — vê 4 bundles em vez de 7, e 23 perguntas em vez
//    de 42.
//
// 2. O BUNDLE SÓ ABRE DEPOIS DOS DISPOSITIVOS. Enquanto os três não forem
//    respondidos, não há como saber o que se aplica, e mostrar tudo seria
//    pedir que a pessoa responda e depois descubra que não precisava.
//
// 3. SIM EM TUDO É UM BOTÃO. O caso comum na UTI é o bundle cumprido; o
//    que a tela não pode é deixar "sim em tudo" ser mais fácil do que a
//    verdade. Então o botão preenche os itens e DEIXA VISÍVEL cada
//    resposta, uma por uma, para a pessoa desmarcar o que não foi feito.
//
// 4. "NÃO" PEDE MOTIVO NA HORA, num campo que abre do lado. Motivo pedido
//    depois é motivo que não se escreve.
//
// ── 🔴 A TRAVA ──────────────────────────────────────────────
//
// A tela NÃO GRAVA com dispositivo em branco. Não é rigor: em branco
// gravado como `false` encolhe o denominador do indicador de infecção, e a
// densidade de incidência sobe sem infecção nenhuma. Em branco é "ninguém
// olhou", e "ninguém olhou" tem de ficar sem linha — é o DIA CEGO, que a
// aba Indicadores conta e nomeia.
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useCallback, useMemo } from "react";
import { carregarMapa, salvarDia } from "./dados.js";
import { bundlesDoLeito, avaliarBundle, SIM, NAO, NA } from "./bundles.js";
import { ORDEM_DISPOSITIVOS, DISPOSITIVOS } from "./indicadores.js";
import { cx, NIVEL_COR, Falha, Tag, Nota, Metrica } from "./estilo.jsx";

/** Um botão de três estados, ou de dois quando o item não admite dispensa. */
function Resposta({ valor, onMuda, admiteNa, titulo }) {
  const opcoes = admiteNa
    ? [[SIM, "Sim", "verde"], [NAO, "Não", "vermelho"], [NA, "N/A", "amarelo"]]
    : [[SIM, "Sim", "verde"], [NAO, "Não", "vermelho"]];
  return (
    <div style={{ display: "inline-flex", gap: 3, flexShrink: 0 }} title={titulo}>
      {opcoes.map(([v, rotulo, cor]) => {
        const on = valor === v;
        const c = NIVEL_COR[cor];
        return (
          <button key={v} type="button" onClick={() => onMuda(on ? null : v)} style={{
            border: `1px solid ${on ? c : "var(--border)"}`,
            background: on ? `color-mix(in srgb, ${c} 20%, transparent)` : "transparent",
            color: on ? c : "var(--text-3)",
            fontWeight: on ? 700 : 500, fontSize: 11.5, fontFamily: "inherit",
            borderRadius: 7, padding: "4px 9px", cursor: "pointer", minWidth: 40,
          }}>{rotulo}</button>
        );
      })}
    </div>
  );
}

function BundleBloco({ bundle, respostas, onMuda }) {
  const avaliado = useMemo(() => avaliarBundle(bundle, respostas), [bundle, respostas]);

  const corDoTopo = avaliado.conforme === true ? "verde"
    : avaliado.conforme === false ? "vermelho"
    : "amarelo";

  function simEmTudo() {
    const novo = { ...respostas };
    for (const i of bundle.itens) if (novo[i.chave] == null) novo[i.chave] = SIM;
    onMuda(novo);
  }

  return (
    <div style={{
      border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px",
      marginBottom: 8, background: "color-mix(in srgb, var(--surface) 60%, transparent)",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <strong style={{ fontSize: 12.5 }}>{bundle.nome}</strong>
        <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{bundle.sub}</span>
        <Tag cor={corDoTopo}>
          {avaliado.conforme === true ? "conforme"
            : avaliado.conforme === false ? `${avaliado.naoConformes.length} não conforme`
            : `faltam ${avaliado.pendentes.length}`}
        </Tag>
        {avaliado.naoSeAplica.length > 0 && (
          <Tag cor="amarelo" titulo="Itens dispensados saem do denominador da conformidade">
            {avaliado.naoSeAplica.length} N/A
          </Tag>
        )}
        {avaliado.pendentes.length > 0 && (
          <button type="button" onClick={simEmTudo} style={{ ...cx.botaoVazio, marginLeft: "auto", padding: "4px 10px", fontSize: 11 }}>
            Marcar os pendentes como Sim
          </button>
        )}
      </div>

      {bundle.itens.map(i => {
        const v = respostas[i.chave] ?? null;
        const precisaMotivo = v === NAO;
        return (
          <div key={i.chave} style={{ marginBottom: 5 }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 9 }}>
              <Resposta
                valor={v} admiteNa={!!i.podeNaoSeAplicar}
                titulo={i.podeNaoSeAplicar ? `N/A quando: ${i.naoSeAplicaQuando}` : "Este item sempre se aplica"}
                onMuda={nv => onMuda({ ...respostas, [i.chave]: nv })}
              />
              <span style={{ fontSize: 12, lineHeight: 1.45, paddingTop: 3, color: v == null ? "var(--text-3)" : "var(--text-2)" }}>
                {i.rotulo}
                {i.podeNaoSeAplicar && (
                  <span style={{ fontSize: 10.5, color: "var(--text-muted)", fontStyle: "italic" }}>
                    {" "}— N/A quando: {i.naoSeAplicaQuando}
                  </span>
                )}
              </span>
            </div>
            {/* 🔴 O motivo é pedido NA HORA. Depois é motivo que não se escreve. */}
            {precisaMotivo && (
              <input
                value={respostas[`${i.chave}_motivo`] || ""}
                onChange={e => onMuda({ ...respostas, [`${i.chave}_motivo`]: e.target.value })}
                placeholder="Por que não foi feito? (o 'não' sem motivo não vira conduta)"
                style={{ ...cx.input, marginTop: 4, marginLeft: 132, width: "calc(100% - 140px)", fontSize: 12, padding: "6px 9px" }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function LeitoBloco({ leito, canEdit, onSalvo, sb, currentUser, hoje }) {
  const salvo = leito.dia;
  const [disp, setDisp] = useState({
    vm: salvo?.vm ?? null, cvc: salvo?.cvc ?? null, svd: salvo?.svd ?? null,
  });
  const [desde, setDesde] = useState({
    vm_desde: salvo?.vm_desde || "", cvc_desde: salvo?.cvc_desde || "", svd_desde: salvo?.svd_desde || "",
  });
  const [bundles, setBundles] = useState(salvo?.bundles || {});
  const [metaRass, setMetaRass] = useState(salvo?.meta_rass || "");
  const [obs, setObs] = useState(salvo?.observacao || "");
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState(null);
  const [aberto, setAberto] = useState(!salvo);

  const tresRespondidos = ORDEM_DISPOSITIVOS.every(k => disp[k] === true || disp[k] === false);
  const aplicaveis = useMemo(() => (tresRespondidos ? bundlesDoLeito(disp) : []), [disp, tresRespondidos]);

  const avaliados = useMemo(
    () => aplicaveis.map(b => avaliarBundle(b, bundles[b.chave] || {})),
    [aplicaveis, bundles],
  );
  const pendentes = avaliados.reduce((n, a) => n + (a?.pendentes?.length || 0), 0);

  async function gravar() {
    setErro(null);
    setGravando(true);
    const r = await salvarDia(sb, {
      admissao_id: leito.admissao.id,
      prontuario: leito.prontuario,
      dia: hoje,
      ...disp,
      vm_desde: desde.vm_desde || null,
      cvc_desde: desde.cvc_desde || null,
      svd_desde: desde.svd_desde || null,
      bundles, meta_rass: metaRass || null, observacao: obs || null,
    }, currentUser);
    setGravando(false);
    if (!r.ok) { setErro(r.motivo); return; }
    setAberto(false);
    onSalvo?.();
  }

  return (
    <div style={{
      ...cx.card, marginBottom: 10,
      borderColor: salvo ? `color-mix(in srgb, ${NIVEL_COR.verde} 30%, var(--border))`
        : `color-mix(in srgb, ${NIVEL_COR.vermelho} 35%, var(--border))`,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 14 }}>{leito.leito}</strong>
        <span style={{ fontSize: 12.5 }}>{leito.iniciais || "??"}</span>
        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>· {leito.prontuario}</span>
        {leito.diasDeUti != null && <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{leito.diasDeUti}º dia</span>}
        {salvo
          ? <Tag cor="verde">registrado{salvo.registrado_por ? ` por ${salvo.registrado_por}` : ""}</Tag>
          : <Tag cor="vermelho">sem registro hoje — vira DIA CEGO</Tag>}
        {salvo && pendentes > 0 && <Tag cor="amarelo">{pendentes} item(ns) de bundle pendente(s)</Tag>}
        <button type="button" onClick={() => setAberto(!aberto)} style={{ ...cx.botaoVazio, marginLeft: "auto" }}>
          {aberto ? "Fechar" : "Abrir"}
        </button>
      </div>

      {aberto && (
        <div style={{ marginTop: 12 }}>
          {/* 1. OS DISPOSITIVOS — primeiro, porque decidem o resto */}
          <div style={{ ...cx.rotulo, marginBottom: 6 }}>1. Dispositivos de hoje — decidem quais bundles aparecem</div>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 10 }}>
            {ORDEM_DISPOSITIVOS.map(k => (
              <div key={k} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Resposta
                    valor={disp[k] === true ? SIM : disp[k] === false ? NAO : null}
                    admiteNa={false}
                    titulo={DISPOSITIVOS[k].nome}
                    onMuda={v => setDisp({ ...disp, [k]: v === SIM ? true : v === NAO ? false : null })}
                  />
                  <span style={{ fontSize: 12.5 }}>{DISPOSITIVOS[k].nome}</span>
                </div>
                {disp[k] === true && (
                  <input type="date" value={desde[`${k}_desde`]}
                         onChange={e => setDesde({ ...desde, [`${k}_desde`]: e.target.value })}
                         title={`Desde quando o ${DISPOSITIVOS[k].nome.toLowerCase()} está instalado`}
                         style={{ ...cx.input, fontSize: 11.5, padding: "5px 8px" }} />
                )}
              </div>
            ))}
          </div>

          {!tresRespondidos && (
            <Nota cor={NIVEL_COR.amarelo}>
              Responda os <strong>três</strong> para os bundles aparecerem. Em branco não é
              &ldquo;não tem&rdquo;: o dia sem resposta fica <strong>sem linha</strong>, conta
              como dia cego e não encolhe o denominador do indicador de infecção.
            </Nota>
          )}

          {/* 2. OS BUNDLES — só os que se aplicam */}
          {tresRespondidos && (
            <>
              <div style={{ ...cx.rotulo, marginBottom: 6 }}>
                2. Bundles que se aplicam a este leito — {aplicaveis.length} de 7
              </div>
              {aplicaveis.map(b => (
                <BundleBloco key={b.chave} bundle={b}
                             respostas={bundles[b.chave] || {}}
                             onMuda={r => setBundles({ ...bundles, [b.chave]: r })} />
              ))}

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginTop: 10 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <span style={cx.rotulo}>Meta de RASS do dia</span>
                  <input value={metaRass} onChange={e => setMetaRass(e.target.value)}
                         placeholder="ex.: −2 a 0" style={{ ...cx.input, width: 130 }} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 240px" }}>
                  <span style={cx.rotulo}>Observação do dia</span>
                  <input value={obs} onChange={e => setObs(e.target.value)} style={cx.input} />
                </label>
                <button type="button" onClick={gravar} disabled={gravando || !canEdit} style={{
                  ...cx.botao, opacity: gravando || !canEdit ? 0.55 : 1,
                  cursor: gravando || !canEdit ? "default" : "pointer",
                }}>
                  {gravando ? "Gravando…" : salvo ? "Atualizar o dia" : "Gravar o dia"}
                </button>
              </div>
              {!canEdit && (
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 6 }}>
                  Seu perfil tem a UTI em leitura. Para registrar, precisa de escrita no módulo.
                </div>
              )}
              {erro && (
                <div style={{ fontSize: 12.5, color: NIVEL_COR.vermelho, marginTop: 8, lineHeight: 1.5 }}>{erro}</div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function ChecklistView({ sb, currentUser, canEdit }) {
  const [dados, setDados] = useState({ leitos: [], incompleto: false, naoLeu: {}, hoje: null });
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const r = await carregarMapa(sb).catch(() => ({ leitos: [], incompleto: true, naoLeu: {} }));
    setDados(r);
    setCarregando(false);
  }, [sb]);
  useEffect(() => { carregar(); }, [carregar]);

  // Só quem tem admissão aberta na UTI entra no checklist. Leito ocupado
  // sem admissão aparece no Mapa como furo — aqui não há onde pendurar o
  // registro, e inventar uma admissão escondida seria pior.
  const comAdmissao = dados.leitos.filter(l => l.admissao);
  const semRegistro = comAdmissao.filter(l => !l.dia);
  const semAdmissao = dados.leitos.filter(l => l.semAdmissao);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
        <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0, flex: "1 1 320px" }}>
          Os dispositivos vêm primeiro porque decidem quais bundles aparecem — paciente
          extubado e sem cateter responde 23 perguntas em vez de 42.
        </p>
        <button onClick={carregar} disabled={carregando} style={cx.botaoVazio}>
          {carregando ? "Atualizando…" : "Atualizar"}
        </button>
      </div>

      <Falha quando={dados.incompleto} oQue="parte dos dados da UTI" />

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <Metrica label="Pacientes na UTI" valor={dados.naoLeu.leitos ? null : comAdmissao.length}
                 sub="com admissão aberta no módulo" />
        <Metrica label="Falta registrar hoje" valor={comAdmissao.length ? semRegistro.length : null}
                 cor={semRegistro.length ? NIVEL_COR.vermelho : NIVEL_COR.verde}
                 sub={semRegistro.length ? semRegistro.map(l => l.leito).join(", ") : "nenhum — o dia está fechado"} />
        <Metrica label="Dia" valor={dados.hoje ? dados.hoje.split("-").reverse().join("/") : null}
                 sub="o registro é por dia civil local" />
      </div>

      {semAdmissao.length > 0 && (
        <Nota cor={NIVEL_COR.vermelho}>
          <strong>{semAdmissao.map(l => l.leito).join(", ")}</strong> está ocupado sem admissão
          na UTI, então não há onde pendurar o registro do dia. Admita o paciente primeiro —
          enquanto isso não acontecer, ele fica fora de todo indicador.
        </Nota>
      )}

      {!carregando && comAdmissao.length === 0 && !dados.incompleto && (
        <Nota>Nenhum paciente com admissão aberta na UTI. Comece pela aba <em>Admissão</em>.</Nota>
      )}

      {comAdmissao.map(l => (
        <LeitoBloco key={l.leito} leito={l} sb={sb} currentUser={currentUser} canEdit={canEdit}
                    hoje={dados.hoje} onSalvo={carregar} />
      ))}
    </div>
  );
}
