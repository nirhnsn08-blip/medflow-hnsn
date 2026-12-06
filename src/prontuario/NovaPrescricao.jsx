// ═══════════════════════════════════════════════════════════
// NOVA PRESCRIÇÃO DA INTERNAÇÃO
//
// Duas coisas que este formulário faz e que valem explicação:
//
// 1. Os alertas de farmácia clínica aparecem ENQUANTO se monta, não
//    depois de assinar. Alerta que chega depois da assinatura é auditoria;
//    alerta que chega antes é prevenção.
//
// 2. Quem pode assinar depende da CATEGORIA PROFISSIONAL, não do perfil de
//    acesso. Prescrição médica é do médico; prescrição de enfermagem é
//    privativa do enfermeiro (COFEN 736/2024, arts. 6º e 7º). Um
//    adm_master administrativo não assina nenhuma das duas.
//
// 3. "SEM LIBERAR" × "LIBERADA" (12/2026, auditoria Valentrax × Tasy).
//    O que se monta aqui é um RASCUNHO gravado no banco, que só o autor vê:
//    fechar a tela, trocar de item ou a sessão cair não perde nada. LIBERAR
//    é o ato que assina — daí em diante é registro definitivo. As regras
//    estão em `prescricao-rascunho.js`; o banco, em
//    supabase/migracao-pep-prescricao-rascunho.sql.
// ═══════════════════════════════════════════════════════════

import { useState, useMemo } from "react";
import { analisarPrescricaoClinica, FARM_GRAV } from "../clinico/alertas.js";
import { podeClinico, motivoDaRecusa, assinaturaDe } from "../clinico/papeis.js";
import { salvarRascunhoPrescricao, descartarRascunhoPrescricao, rebasearRascunhoPrescricao,
         lerPrescricoesAgora, liberarPrescricao } from "./dados.js";
import { copiarAnterior, rascunhoDesatualizado } from "./prescricao-rascunho.js";
import {
  FREQUENCIAS, FORMULARIO_VAZIO, DILUENTES, DISPOSITIVOS_O2, FIO2_VENTURI, precisaDeFio2,
  montarItem, padraoDoTipo, agruparItens, resumoDoItem,
} from "./prescricao-grupos.js";
import { naoDeuParaLer } from "../util/leitura.js";
import { fmtDataBR } from "../util/datas.js";

const VIAS = ["VO", "EV", "IM", "SC", "SL", "IN", "INAL", "TOP", "RET", "OFT", "NAS", "SNE"];
// Os tipos, na ordem dos grupos do Tasy (ver `GRUPOS` em prescricao-grupos.js).
const TIPOS_ITEM = [
  ["dieta", "Dieta"],
  ["medicamento", "Medicamento"], ["solucao", "Solução / soro"],
  ["gasoterapia", "Gasoterapia (O₂)"],
  ["cuidado", "Cuidado de enfermagem"], ["procedimento", "Procedimento"],
];

const inp = { background: "var(--input-bg)", border: "1px solid var(--border)", borderRadius: 6, padding: "8px 10px", color: "var(--text)", fontSize: 13, outline: "none", width: "100%", boxSizing: "border-box" };
const lbl = { fontSize: 10.5, color: "var(--text-muted)", display: "block", marginBottom: 3 };
const cartao = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "14px 16px", marginBottom: 14 };

const horaDe = d => (d ? new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
const dataHoraDe = d => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

/*
 * `rascunho`: o rascunho deste autor para esta internação, se houver — a
 * tela abre nele. `itensAnteriores`: os itens ATIVOS da prescrição vigente,
 * para "copiar a anterior" (suspenso não volta por cópia).
 */
export default function NovaPrescricao({ sb, episodio, currentUser, medById, meds = [], interacoes = [], incompatY = [], ctx = {}, prescricaoAnterior, itensAnteriores = [], rascunho = null, onPronto, onCancelar }) {
  const [tipo, setTipo] = useState(rascunho?.tipo || "medica");
  const [itens, setItens] = useState(Array.isArray(rascunho?.itens) ? rascunho.itens : []);
  const [obs, setObs] = useState(rascunho?.observacao || "");
  // O rascunho como o banco o tem. `null` = ainda não foi gravado.
  const [gravado, setGravado] = useState(rascunho);
  const [mudouDesdeSalvar, setMudouDesdeSalvar] = useState(false);
  const [aviso, setAviso] = useState(null);           // { tom, texto }
  // Outra prescrição foi liberada enquanto este rascunho estava aberto.
  const [desatualizado, setDesatualizado] = useState(null);   // a vigente nova
  const [f, setF] = useState(FORMULARIO_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  // Trocar o tipo traz a via e a frequência de costume (soro EV; O₂ contínuo).
  const setTipoItem = t => setF(p => ({ ...p, tipo: t, ...padraoDoTipo(t) }));
  // Toda mudança no que vai ser liberado marca o rascunho como não salvo.
  const mudar = fn => (...a) => { fn(...a); setMudouDesdeSalvar(true); };
  const setItensM = mudar(setItens);
  const setObsM = mudar(setObs);
  const setTipoM = mudar(setTipo);

  const ato = tipo === "medica" ? "prescricao_medica" : "prescricao_enfermagem";
  const pode = podeClinico(currentUser, ato);
  const assinatura = assinaturaDe(currentUser);

  // Alertas recalculados a cada item adicionado — antes de assinar. O
  // contexto vem PRONTO de ProntuarioInternado (contextoDoInternado): esta
  // tela montava o seu próprio, com idade e clearance nulos, e por isso os
  // alertas de criança, idoso e ajuste renal sumiam justamente aqui.

  const alertas = useMemo(() => {
    const paraMotor = itens.map(i => ({ ...i, medicamento_nome: i.descricao }));
    return itens.length ? analisarPrescricaoClinica(paraMotor, ctx, medById, interacoes, incompatY) : [];
  }, [itens, ctx, medById, interacoes, incompatY]);

  // A conta da vazão aparece ENQUANTO se preenche: quem prescreve vê
  // "83,3 mL/h · 28 gotas/min" antes de adicionar, e percebe o "10 min" que
  // devia ser "10 h".
  const previa = useMemo(() => montarItem(f, { medById }), [f, medById]);

  function adicionar() {
    const r = montarItem(f, { medById });
    if (r.erro) { setAviso({ tom: "erro", texto: r.erro }); return; }
    setItensM(p => [...p, r.item]);
    setAviso(r.avisos.length ? { tom: "atencao", texto: `${r.item.descricao}: ${r.avisos.join(" ")}` } : null);
    // Volta ao formulário vazio, mas no MESMO tipo: quem prescreve três
    // antibióticos não quer escolher "Medicamento" três vezes.
    setF(p => ({ ...FORMULARIO_VAZIO, tipo: p.tipo, ...padraoDoTipo(p.tipo), via: p.via, frequencia: p.frequencia }));
  }

  /** Grava o rascunho como está na tela. Devolve o rascunho gravado, ou null. */
  async function salvar({ silencioso = false } = {}) {
    const r = await salvarRascunhoPrescricao(sb, episodio, {
      id: gravado?.id || null, tipo, itens, observacao: obs,
      // Só conta na criação: a vigente de QUANDO o rascunho nasceu.
      baseId: prescricaoAnterior?.id ?? null,
    });
    if (!r.ok) { setAviso({ tom: "erro", texto: r.erro }); return null; }
    setGravado(r.rascunho);
    setMudouDesdeSalvar(false);
    if (!silencioso) setAviso({ tom: "ok", texto: `Rascunho salvo às ${horaDe(r.rascunho.atualizado_em)}. Só você vê — nada vai para a farmácia nem para a enfermagem antes de liberar.` });
    return r.rascunho;
  }

  async function salvarRascunho() {
    setSalvando(true);
    await salvar();
    setSalvando(false);
  }

  function copiar() {
    const r = copiarAnterior(itens, itensAnteriores);
    if (r.copiados) setItensM(r.itens);
    setAviso({
      tom: r.copiados ? "atencao" : "ok",
      texto: r.copiados
        ? `${r.copiados} item(ns) copiado(s) da prescrição de ${prescricaoAnterior?.data_referencia ? fmtDataBR(prescricaoAnterior.data_referencia) : "antes"}${r.repetidos ? ` (${r.repetidos} já estava(m) aqui)` : ""}. Revise dose, via e duração de cada um antes de liberar — a duração vem como estava escrita na anterior.`
        : "Todos os itens da prescrição anterior já estão neste rascunho.",
    });
  }

  async function liberar() {
    if (!pode || !itens.length) return;
    const graves = alertas.filter(a => a.gravidade === "alta");
    if (graves.length && !confirm(
      `Esta prescrição tem ${graves.length} alerta(s) de gravidade ALTA:\n\n` +
      graves.map(a => `• ${a.titulo}: ${a.detalhe}`).join("\n\n") +
      `\n\nLiberar mesmo assim?`)) return;
    if (!confirm("Liberar assina a prescrição com data/hora. Depois de liberada ela NÃO pode ser editada nem apagada — só suspensa item a item ou substituída por outra. Confirma?")) return;

    setSalvando(true);
    setAviso(null);
    try {
      // 1) o que está na tela vai para o rascunho — é ELE que se libera.
      const r = (mudouDesdeSalvar || !gravado) ? await salvar({ silencioso: true }) : gravado;
      if (!r) return;

      // 2) 🔴 a prescrição vigente AGORA, lida do banco — a da tela pode ter
      // horas. Se outra foi liberada no meio, liberar esta a substituiria
      // sem que o autor a tivesse visto. O banco também recusa; conferir
      // aqui é o que deixa a tela MOSTRAR a nova em vez de só recusar.
      const agora = await lerPrescricoesAgora(sb, episodio.id);
      if (naoDeuParaLer(agora)) {
        setAviso({ tom: "erro", texto: "Não consegui conferir a prescrição atual do paciente, e por isso NADA foi liberado. O rascunho está salvo. Tente de novo." });
        return;
      }
      const conf = rascunhoDesatualizado(r, agora);
      if (conf.desatualizado) { setDesatualizado(conf.vigente || { id: null }); return; }

      // 3) libera — cabeçalho, itens e o fim do rascunho numa transação.
      // `currentUser` inteiro: a camada de dados congela conselho e
      // registro dentro da prescrição (CFM 2.299/2021, art. 2º).
      const lib = await liberarPrescricao(sb, r, currentUser);
      if (!lib.ok) { setAviso({ tom: "erro", texto: lib.erro }); return; }
      onPronto?.();
    } finally {
      setSalvando(false);
    }
  }

  /** O autor viu a prescrição nova e decide seguir: o rascunho passa a substituí-la. */
  async function revisadoSeguir() {
    if (!gravado?.id) return;
    setSalvando(true);
    const ok = await rebasearRascunhoPrescricao(sb, gravado.id, desatualizado?.id ?? null);
    setSalvando(false);
    if (!ok) { setAviso({ tom: "erro", texto: "Não consegui atualizar o rascunho. O aviso vermelho no topo diz o motivo." }); return; }
    setGravado(g => ({ ...g, base_prescricao_id: desatualizado?.id ?? null }));
    setDesatualizado(null);
    setAviso({ tom: "ok", texto: "Rascunho atualizado: ao liberar, ele substitui a prescrição que você acabou de ver. Libere quando estiver pronto." });
  }

  async function descartar() {
    if (!gravado?.id) { onCancelar?.(); return; }
    if (!confirm("Descartar o rascunho? Os itens montados aqui se perdem. Nenhuma prescrição liberada é afetada.")) return;
    setSalvando(true);
    const r = await descartarRascunhoPrescricao(sb, gravado.id);
    setSalvando(false);
    if (!r.ok) { setAviso({ tom: "erro", texto: r.erro }); return; }
    onCancelar?.();
  }

  function fechar() {
    if (mudouDesdeSalvar && itens.length &&
        !confirm("Há mudanças que ainda não foram salvas no rascunho. Fechar sem salvar?")) return;
    onCancelar?.();
  }

  const medsOrdenados = useMemo(
    () => [...meds].sort((a, b) => (a.nome || "").localeCompare(b.nome || "")), [meds]);

  return (
    <div>
      <div style={cartao}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
          <strong style={{ fontSize: 14 }}>{gravado ? "Prescrição sem liberar" : "Nova prescrição"}</strong>
          <span style={{ fontSize: 10.5, fontWeight: 800, color: "#d97706", background: "#d977061a", border: "1px solid #d9770655", borderRadius: 99, padding: "2px 9px" }}>
            RASCUNHO · só você vê
          </span>
          <select value={tipo} onChange={e => setTipoM(e.target.value)} style={{ ...inp, width: "auto" }}>
            <option value="medica">Prescrição médica</option>
            <option value="enfermagem">Prescrição de enfermagem</option>
          </select>
          {prescricaoAnterior && (
            <span style={{ fontSize: 11.5, color: "#d97706" }}>
              substitui a prescrição de {fmtDataBR(prescricaoAnterior.data_referencia)}
            </span>
          )}
          <button onClick={fechar} style={{ marginLeft: "auto", background: "transparent", color: "var(--text-muted)", border: "1px solid var(--border)", borderRadius: 6, padding: "6px 12px", fontSize: 12.5, cursor: "pointer" }}>Fechar</button>
        </div>

        {!pode && (
          <div style={{ background: "#f43f5e18", border: "1px solid #f43f5e55", borderRadius: 8, padding: "10px 13px", fontSize: 12.5, color: "#f43f5e", fontWeight: 600, marginBottom: 12 }}>
            {motivoDaRecusa(currentUser, ato)}
          </div>
        )}
        {pode && !assinatura.completa && (
          <div style={{ background: "#d9770618", border: "1px solid #d9770655", borderRadius: 8, padding: "9px 13px", fontSize: 12, color: "#d97706", marginBottom: 12 }}>
            Seu cadastro não tem registro de conselho. A prescrição sai assinada com seu nome, mas incompleta
            para a CFM 2.299/2021 — peça ao administrador para incluir seu {assinatura.conselho || "conselho"}.
          </div>
        )}

        {/* COPIAR A ANTERIOR — o ponto de partida de quem represcreve o dia
            seguinte. Só os itens ATIVOS: o suspenso não volta por cópia. */}
        {itensAnteriores.length > 0 && (
          <button onClick={copiar} disabled={salvando}
            style={{ background: "transparent", color: "#38bdf8", border: "1px solid #38bdf866", borderRadius: 6, padding: "7px 13px", fontWeight: 700, fontSize: 12.5, cursor: "pointer", marginBottom: 12 }}>
            Copiar prescrição anterior ({itensAnteriores.length} {itensAnteriores.length === 1 ? "item ativo" : "itens ativos"})
          </button>
        )}

        {/* CONSTRUTOR DE ITEM */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: 8, alignItems: "end" }}>
          <div>
            <label style={lbl} htmlFor="np-tipo">Tipo</label>
            <select id="np-tipo" value={f.tipo} onChange={e => setTipoItem(e.target.value)} style={inp}>
              {TIPOS_ITEM.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </div>
          {f.tipo === "medicamento" && (
            <div style={{ gridColumn: "span 2" }}>
              <label style={lbl}>Medicamento</label>
              <select value={f.medicamento_id} onChange={e => set("medicamento_id", e.target.value)} style={inp}>
                <option value="">Escolha…</option>
                {medsOrdenados.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
            </div>
          )}
          {f.tipo === "solucao" && (
            <>
              <div>
                <label style={lbl} htmlFor="np-solucao">Solução</label>
                <select id="np-solucao" value={f.diluicao} onChange={e => set("diluicao", e.target.value)} style={inp}>
                  {DILUENTES.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label style={lbl} htmlFor="np-aditivos">Aditivos (opcional)</label>
                <input id="np-aditivos" value={f.aditivos} onChange={e => set("aditivos", e.target.value)} placeholder="Ex.: KCl 19,1% 10 mL" style={inp} />
              </div>
            </>
          )}
          {f.tipo === "gasoterapia" && (
            <>
              <div style={{ gridColumn: "span 2" }}>
                <label style={lbl} htmlFor="np-disp">Dispositivo</label>
                <select id="np-disp" value={f.o2_dispositivo} onChange={e => set("o2_dispositivo", e.target.value)} style={inp}>
                  {DISPOSITIVOS_O2.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </div>
              {precisaDeFio2(f.o2_dispositivo) ? (
                <div>
                  <label style={lbl} htmlFor="np-fio2">FiO₂ (%)</label>
                  {f.o2_dispositivo === "venturi"
                    ? <select id="np-fio2" value={f.o2_fio2} onChange={e => set("o2_fio2", e.target.value)} style={inp}>
                        <option value="">Válvula…</option>
                        {FIO2_VENTURI.map(v => <option key={v} value={v}>{v}%</option>)}
                      </select>
                    : <input id="np-fio2" type="number" value={f.o2_fio2} onChange={e => set("o2_fio2", e.target.value)} style={inp} />}
                </div>
              ) : (
                <div>
                  <label style={lbl} htmlFor="np-fluxo">Fluxo (L/min)</label>
                  <input id="np-fluxo" type="number" step="any" value={f.o2_fluxo_l_min} onChange={e => set("o2_fluxo_l_min", e.target.value)} style={inp} />
                </div>
              )}
              <div>
                <label style={lbl} htmlFor="np-alvo">SpO₂ alvo (%)</label>
                <input id="np-alvo" type="number" value={f.spo2_alvo} onChange={e => set("spo2_alvo", e.target.value)} placeholder="Ex.: 92" style={inp} />
              </div>
            </>
          )}
          {!["medicamento", "solucao", "gasoterapia"].includes(f.tipo) && (
            <div style={{ gridColumn: "span 2" }}>
              <label style={lbl}>Descrição</label>
              <input value={f.descricao} onChange={e => set("descricao", e.target.value)}
                placeholder={f.tipo === "dieta" ? "Ex.: dieta branda, hipossódica" : "Ex.: mudança de decúbito 2/2h"} style={inp} />
            </div>
          )}
          {!["solucao", "gasoterapia"].includes(f.tipo) && (
            <>
              <div>
                <label style={lbl}>Dose</label>
                <input type="number" step="any" value={f.dose_valor} onChange={e => set("dose_valor", e.target.value)} style={inp} />
              </div>
              <div>
                <label style={lbl}>Unidade</label>
                <input value={f.dose_unidade} onChange={e => set("dose_unidade", e.target.value)} style={inp} />
              </div>
            </>
          )}
          {f.tipo !== "gasoterapia" && (
            <div>
              <label htmlFor="np-via" style={lbl}>Via</label>
              <select id="np-via" value={f.via} onChange={e => set("via", e.target.value)} style={inp}>
                {VIAS.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
          )}
          <div>
            <label style={lbl} htmlFor="np-freq">Frequência</label>
            <select id="np-freq" value={f.frequencia} onChange={e => set("frequencia", e.target.value)} style={inp}>
              {FREQUENCIAS.map(x => <option key={x.label} value={x.label}>{x.label}</option>)}
            </select>
          </div>
          {f.frequencia === "Se necessário (SN)" && (
            <div style={{ gridColumn: "span 2" }}>
              <label style={lbl} htmlFor="np-sn">Se necessário — quando?</label>
              <input id="np-sn" value={f.condicao_sos} onChange={e => set("condicao_sos", e.target.value)} placeholder="Ex.: se dor ≥ 4, se T ≥ 37,8 °C" style={inp} />
            </div>
          )}
          <div>
            <label style={lbl}>Dias</label>
            <input type="number" value={f.duracao_dias} onChange={e => set("duracao_dias", e.target.value)} style={inp} />
          </div>
          {f.tipo === "medicamento" && f.via === "EV" && (
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-3)", paddingBottom: 9 }}>
              <input type="checkbox" checked={f.diluir} onChange={e => set("diluir", e.target.checked)} /> Diluir
            </label>
          )}
          <button onClick={adicionar} style={{ background: "#2dd4bf22", color: "#2dd4bf", border: "1px solid #2dd4bf66", borderRadius: 6, padding: "9px 14px", fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}>+ Adicionar</button>
        </div>

        {/* A INFUSÃO: volume e tempo dão a vazão — ou a vazão direta, no soro contínuo. */}
        {(f.tipo === "solucao" || (f.tipo === "medicamento" && f.via === "EV" && f.diluir)) && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: 8, alignItems: "end", marginTop: 8,
                        padding: "10px 12px", background: "var(--bg-2)", borderRadius: 8 }}>
            {f.tipo === "medicamento" && (
              <div>
                <label style={lbl} htmlFor="np-diluente">Diluente</label>
                <select id="np-diluente" value={f.diluicao} onChange={e => set("diluicao", e.target.value)} style={inp}>
                  {DILUENTES.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            )}
            <div>
              <label style={lbl} htmlFor="np-volume">Volume (mL)</label>
              <input id="np-volume" type="number" step="any" value={f.volume_ml} onChange={e => set("volume_ml", e.target.value)} style={inp} />
            </div>
            <div>
              <label style={lbl} htmlFor="np-tempo">Correr em</label>
              <div style={{ display: "flex", gap: 4 }}>
                <input id="np-tempo" type="number" step="any" value={f.tempo_valor} onChange={e => set("tempo_valor", e.target.value)} style={inp} />
                <select aria-label="unidade do tempo" value={f.tempo_unidade} onChange={e => set("tempo_unidade", e.target.value)} style={{ ...inp, width: 70 }}>
                  <option value="h">h</option><option value="min">min</option>
                </select>
              </div>
            </div>
            <div>
              <label style={lbl} htmlFor="np-vazao">ou vazão (mL/h)</label>
              <input id="np-vazao" type="number" step="any" value={f.vazao_ml_h} onChange={e => set("vazao_ml_h", e.target.value)} style={inp} />
            </div>
            <div role="status" aria-label="vazão calculada" style={{ gridColumn: "span 2", fontSize: 12.5, fontWeight: 700, paddingBottom: 9,
                          color: previa.item?.velocidade_infusao ? "#34d399" : "var(--text-muted)" }}>
              {previa.item?.velocidade_infusao
                ? <>= {previa.item.velocidade_infusao}{previa.avisos.some(a => /alta/.test(a)) ? <span style={{ color: "#d97706" }}> · vazão alta</span> : null}</>
                : "Preencha volume e tempo, ou a vazão."}
            </div>
          </div>
        )}
      </div>

      {desatualizado && (
        <div role="alert" style={{ ...cartao, borderLeft: "4px solid #f43f5e", background: "#f43f5e10" }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: "#f43f5e", marginBottom: 6 }}>
            Outra prescrição foi liberada enquanto este rascunho estava aberto
          </div>
          <div style={{ fontSize: 12.5, color: "var(--text-3)", marginBottom: 10 }}>
            {desatualizado.id
              ? <>Liberada {desatualizado.prescritor_nome ? <>por <strong>{desatualizado.prescritor_nome}</strong> </> : null}em {dataHoraDe(desatualizado.assinada_em)}. </>
              : null}
            Liberar este rascunho agora a substituiria. Feche, veja a prescrição atual na aba Prescrição — o rascunho continua salvo — e volte.
            Se já viu e o seu rascunho deve valer no lugar dela, siga.
          </div>
          <button onClick={revisadoSeguir} disabled={salvando}
            style={{ background: "transparent", color: "#f43f5e", border: "1px solid #f43f5e88", borderRadius: 6, padding: "7px 13px", fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}>
            Já revisei — o rascunho substitui a atual
          </button>
        </div>
      )}

      {aviso && (
        <div role={aviso.tom === "erro" ? "alert" : "status"}
          style={{ ...cartao, fontSize: 12.5, fontWeight: 600,
                   color: aviso.tom === "erro" ? "#f43f5e" : aviso.tom === "atencao" ? "#d97706" : "#34d399",
                   borderLeft: `4px solid ${aviso.tom === "erro" ? "#f43f5e" : aviso.tom === "atencao" ? "#d97706" : "#34d399"}` }}>
          {aviso.texto}
        </div>
      )}

      {/* ALERTAS — antes de assinar, não depois */}
      {alertas.length > 0 && (
        <div style={{ ...cartao, borderLeft: "4px solid #f43f5e" }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: "#f43f5e", textTransform: "uppercase", letterSpacing: ".07em", marginBottom: 9 }}>
            Alertas nesta prescrição ({alertas.length})
          </div>
          {alertas.map((a, i) => (
            <div key={i} style={{ background: FARM_GRAV[a.gravidade].cor + "11", border: `1px solid ${FARM_GRAV[a.gravidade].cor}44`, borderLeft: `4px solid ${FARM_GRAV[a.gravidade].cor}`, borderRadius: 8, padding: "8px 12px", marginBottom: 7 }}>
              <span style={{ fontSize: 9.5, fontWeight: 800, color: FARM_GRAV[a.gravidade].cor, textTransform: "uppercase" }}>{FARM_GRAV[a.gravidade].label}</span>
              <strong style={{ fontSize: 13, marginLeft: 7 }}>{a.titulo}</strong>
              <div style={{ fontSize: 12.5, color: "var(--text-3)", marginTop: 3 }}>{a.detalhe}</div>
            </div>
          ))}
        </div>
      )}

      {/* ITENS EM MONTAGEM */}
      <div style={cartao}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: ".07em", marginBottom: 10 }}>
          Itens ({itens.length})
        </div>
        {itens.length === 0
          ? <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Nenhum item adicionado.</div>
          : agruparItens(itens).map(g => (
              <div key={g.chave} style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 10.5, fontWeight: 800, color: "#38bdf8", textTransform: "uppercase", letterSpacing: ".06em", padding: "6px 0 2px" }}>
                  {g.titulo}
                </div>
                {g.itens.map(({ item: i, indice: k }) => (
                  <div key={k} style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap", padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                    <strong style={{ fontSize: 13 }}>{i.descricao}</strong>
                    <span style={{ fontSize: 12, color: "var(--text-3)" }}>{resumoDoItem(i)}</span>
                    {i.se_necessario && <span style={{ fontSize: 10, fontWeight: 800, color: "#d97706" }}>SOS</span>}
                    {i.copiado && <span title="Veio da prescrição anterior — revise antes de liberar" style={{ fontSize: 10, fontWeight: 800, color: "#38bdf8" }}>COPIADO · revise</span>}
                    <button aria-label={`Remover ${i.descricao}`} onClick={() => setItensM(p => p.filter((_, x) => x !== k))}
                      style={{ marginLeft: "auto", background: "none", border: "none", color: "#f43f5e", cursor: "pointer", fontSize: 16 }}>×</button>
                  </div>
                ))}
              </div>
            ))}

        <textarea value={obs} onChange={e => setObsM(e.target.value)} rows={2} placeholder="Observação da prescrição (opcional)"
          style={{ ...inp, marginTop: 10, resize: "vertical", fontFamily: "inherit" }} />

        <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
          <button onClick={salvarRascunho} disabled={!pode || salvando || (!mudouDesdeSalvar && !!gravado)}
            style={{ background: "transparent", color: "#d97706", border: "1px solid #d9770688", borderRadius: 7, padding: "10px 14px",
                     fontWeight: 700, fontSize: 13, cursor: pode ? "pointer" : "not-allowed" }}>
            {gravado && !mudouDesdeSalvar ? `Rascunho salvo às ${horaDe(gravado.atualizado_em)}` : "Salvar rascunho"}
          </button>
          {gravado && (
            <button onClick={descartar} disabled={salvando}
              style={{ background: "transparent", color: "var(--text-muted)", border: "1px solid var(--border)", borderRadius: 7, padding: "10px 14px", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
              Descartar rascunho
            </button>
          )}
        </div>
        <button onClick={liberar} disabled={!pode || !itens.length || salvando}
          style={{ width: "100%", marginTop: 10, background: pode && itens.length ? "linear-gradient(90deg, #2dd4bf, #38bdf8)" : "var(--bg-2)",
                   color: pode && itens.length ? "#062a35" : "var(--text-muted)", border: "none", borderRadius: 7,
                   padding: "11px", fontWeight: 800, fontSize: 13.5, cursor: pode && itens.length ? "pointer" : "not-allowed" }}>
          {salvando ? "Aguarde…" : `Liberar prescrição${assinatura.registro_conselho ? ` — ${assinatura.conselho} ${assinatura.registro_conselho}` : ""}`}
        </button>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 7 }}>
          Liberar assina como <strong>{assinatura.profissional_nome}</strong>, com data/hora. Até liberar, é rascunho: só você vê, e
          dá para mudar ou descartar. Depois, é registro imutável — correção se faz por nova prescrição que substitui esta.
        </div>
      </div>
    </div>
  );
}
