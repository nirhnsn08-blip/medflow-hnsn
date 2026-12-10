// ═══════════════════════════════════════════════════════════
// MAPA DA UTI — os 10 leitos numa tela
//
// É a primeira tela do módulo e responde a pergunta que a enfermeira faz ao
// chegar no plantão: "como está a unidade?". Um cartão por leito, e o
// cartão diz o que decide conduta — não o que é fácil de mostrar.
//
// ── O QUE CADA CARTÃO MOSTRA, E POR QUÊ NESSA ORDEM ─────────
//
// 1. Leito e quem está nele (iniciais + prontuário + dia de UTI).
// 2. OS TRÊS DISPOSITIVOS, em etiqueta. São o que define o risco do
//    paciente e o denominador do indicador da unidade.
// 3. RASS, porque é o número que diz se o resto é avaliável.
// 4. Dor — e aqui está a diferença: paciente com RASS ≤ −2 não dá nota
//    para a própria dor, então o cartão mostra BPS/CPOT se houver, e
//    COBRA um deles se só houver a escala 0–10. "Sem queixa de dor" em
//    paciente sedado não é ausência de dor.
// 5. As pendências: checklist do dia não preenchido, bundle incompleto,
//    escala vencida.
//
// ── 🔴 OS DOIS FUROS QUE A TELA GRITA ───────────────────────
//
// · LEITO OCUPADO SEM ADMISSÃO NA UTI. O paciente está lá e o módulo não
//   sabe dele: zero dispositivo-dia, zero bundle, fora de todo indicador.
//   É um paciente invisível para a vigilância, e some em silêncio.
// · ADMISSÃO ABERTA SEM LEITO. Deram alta no Giro de Leitos e não
//   fecharam a admissão da UTI: a permanência média e a taxa de
//   mortalidade saem erradas, porque o paciente nunca "saiu".
//
// Nenhum dos dois dá erro em lugar nenhum do sistema. Por isso a tela os
// mostra em cima, não num relatório.
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useCallback, useMemo } from "react";
import { carregarMapa } from "./dados.js";
import { bundlesDoLeito, avaliarBundle } from "./bundles.js";
import { ORDEM_DISPOSITIVOS, DISPOSITIVOS } from "./indicadores.js";
import { resumoDeInfusoes } from "./vasoativas.js";
import { lerVentilacao } from "./ventilacao.js";
import { cx, AZUL, NIVEL_COR, Falha, Metrica, Tag, Nota, fmtNum } from "./estilo.jsx";

/** A partir de qual RASS a escala de dor 0–10 deixa de ser aplicável. */
const RASS_NAO_RELATA_DOR = -2;

function Cartao({ leito, onAbrir }) {
  const { admissao: adm, dia } = leito;
  const livre = !leito.prontuario;

  const bundles = useMemo(() => (dia ? bundlesDoLeito(dia) : []), [dia]);
  const avaliados = useMemo(
    () => bundles.map(b => avaliarBundle(b, (dia?.bundles || {})[b.chave] || {})),
    [bundles, dia],
  );
  const infusoes = useMemo(
    () => resumoDeInfusoes(leito.infusoes, adm?.peso_kg),
    [leito.infusoes, adm?.peso_kg],
  );
  const vent = useMemo(
    () => (leito.ventilacao ? lerVentilacao(leito.ventilacao, { altura_cm: adm?.altura_cm, sexo: adm?.sexo }) : null),
    [leito.ventilacao, adm?.altura_cm, adm?.sexo],
  );

  const rass = leito.escalas.rass?.score ?? null;
  // Paciente sedado não relata dor: a escala 0–10 não se aplica, e o que
  // vale é BPS ou CPOT. Se não houver nenhum dos dois, é PENDÊNCIA — não
  // "sem dor".
  const sedado = rass != null && rass <= RASS_NAO_RELATA_DOR;
  const dorComportamental = leito.escalas.bps || leito.escalas.cpot;

  const pendencias = [];
  if (leito.semAdmissao) pendencias.push({ grave: true, texto: "Leito ocupado SEM admissão na UTI — este paciente está fora de todo indicador" });
  if (adm && !dia) pendencias.push({ grave: true, texto: "Registro do dia não preenchido — hoje vira DIA CEGO no indicador" });
  if (adm && dia) {
    const incompletos = avaliados.filter(a => a && a.completo === false);
    if (incompletos.length) pendencias.push({ texto: `${incompletos.length} bundle(s) incompleto(s): ${incompletos.map(a => a.bundle.nome).join(", ")}` });
    const naoConformes = avaliados.filter(a => a && a.conforme === false);
    if (naoConformes.length) pendencias.push({ grave: true, texto: `${naoConformes.length} bundle(s) NÃO conforme(s): ${naoConformes.map(a => a.bundle.nome).join(", ")}` });
  }
  if (adm && rass == null) pendencias.push({ texto: "RASS não aferido — sem ele, delirium e dor não são avaliáveis" });
  if (adm && sedado && !dorComportamental) {
    pendencias.push({ grave: true, texto: `RASS ${rass}: o paciente não relata dor. Aplique BPS ou CPOT — a escala 0–10 não serve aqui` });
  }
  if (adm && !adm.altura_cm && dia?.vm) {
    pendencias.push({ grave: true, texto: "Em ventilação mecânica SEM ALTURA registrada — sem altura não há peso predito, e sem peso predito não se sabe se o volume corrente é protetor" });
  }
  if (adm && !adm.peso_kg && infusoes.linhas.length) {
    pendencias.push({ texto: "Infusão contínua sem peso registrado — a dose em µg/kg/min não pode ser calculada" });
  }

  const grave = pendencias.some(p => p.grave);

  return (
    <div style={{
      ...cx.card, marginBottom: 0, padding: "13px 15px",
      borderColor: livre ? "var(--border)"
        : grave ? "color-mix(in srgb, #f87171 50%, var(--border))"
        : `color-mix(in srgb, ${AZUL} 35%, var(--border))`,
      opacity: livre ? 0.62 : 1,
      display: "flex", flexDirection: "column", gap: 8,
    }}>
      {/* Cabeçalho: leito e quem está nele */}
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: "-.01em" }}>{leito.leito}</div>
        {livre
          ? <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {leito.status === "interditado" ? "interditado" : "livre"}
            </span>
          : <>
              <span style={{ fontSize: 13, fontWeight: 600 }}>{leito.iniciais || "??"}</span>
              <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>· {leito.prontuario}</span>
              {leito.diasDeUti != null && (
                <span style={{ fontSize: 11.5, color: "var(--text-muted)", marginLeft: "auto" }}>
                  {leito.diasDeUti}º dia
                </span>
              )}
            </>}
      </div>

      {!livre && (
        <>
          {/* Os três dispositivos — o que define o risco e o denominador */}
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
            {dia
              ? ORDEM_DISPOSITIVOS.map(k => (
                  <Tag key={k} cor={dia[k] ? "laranja" : "verde"} forte={dia[k]}
                       titulo={`${DISPOSITIVOS[k].nome}${dia[k] ? "" : " — não"}`}>
                    {k.toUpperCase()}{dia[k] ? "" : " ✕"}
                  </Tag>
                ))
              : <Tag cor="vermelho">dispositivos não respondidos hoje</Tag>}
          </div>

          {/* Consciência, dor e gravidade */}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 11.5, color: "var(--text-2)" }}>
            <span>RASS <strong style={{ color: rass == null ? "var(--text-muted)" : "var(--text)" }}>
              {rass == null ? "—" : (rass > 0 ? `+${rass}` : rass)}
            </strong></span>
            {leito.escalas.glasgow?.score != null && <span>Glasgow <strong>{leito.escalas.glasgow.score}</strong></span>}
            {dorComportamental
              ? <span>{leito.escalas.bps ? "BPS" : "CPOT"} <strong>{dorComportamental.score}</strong></span>
              : sedado
              ? <Tag cor="vermelho">dor não avaliada (sedado)</Tag>
              : leito.escalas.dor?.score != null
              ? <span>Dor <strong>{leito.escalas.dor.score}</strong>/10</span>
              : null}
            {adm?.saps3 != null && <span>SAPS 3 <strong>{adm.saps3}</strong></span>}
          </div>

          {/* Ventilação: o volume corrente por kg de peso PREDITO */}
          {vent?.vcPorKg && (
            <div style={{ fontSize: 11.5, color: "var(--text-2)", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {vent.modo && <Tag cor={AZUL}>{vent.modo.chave.toUpperCase()}</Tag>}
              {vent.vcPorKg.valor != null
                ? <Tag cor={vent.vcPorKg.nivel} titulo={vent.vcPorKg.porQue}>
                    VC {fmtNum(vent.vcPorKg.valor, 1)} mL/kg
                  </Tag>
                : <Tag cor="amarelo" titulo={vent.vcPorKg.porQue}>VC/kg indisponível</Tag>}
              {vent.distensao?.valor != null && (
                <Tag cor={vent.distensao.nivel} titulo={vent.distensao.porQue}>ΔP {fmtNum(vent.distensao.valor, 0)}</Tag>
              )}
              {vent.pf?.valor != null && (
                <Tag cor={vent.pf.nivel} titulo={vent.pf.porQue}>P/F {vent.pf.valor}</Tag>
              )}
            </div>
          )}

          {/* Infusões contínuas, uma por uma (nunca somadas) */}
          {infusoes.linhas.length > 0 && (
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              {infusoes.linhas.map((l, i) => (
                <Tag key={i} cor={l.nivel || "verde"} titulo={l.aviso || l.porQue}>
                  {l.info?.nome || l.droga} {l.valor == null ? "—" : fmtNum(l.valor, l.valor < 1 ? 2 : 1)} {l.unidade}
                </Tag>
              ))}
            </div>
          )}

          {/* As pendências — o que fazer, não o que contemplar */}
          {pendencias.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 1 }}>
              {pendencias.map((p, i) => (
                <div key={i} style={{
                  fontSize: 11.5, lineHeight: 1.45,
                  color: p.grave ? NIVEL_COR.vermelho : NIVEL_COR.amarelo,
                  display: "flex", gap: 5,
                }}>
                  <span style={{ flexShrink: 0 }}>{p.grave ? "▲" : "•"}</span>
                  <span>{p.texto}</span>
                </div>
              ))}
            </div>
          )}

          {onAbrir && adm && (
            <button onClick={() => onAbrir(leito)} style={{ ...cx.botaoVazio, alignSelf: "flex-start", marginTop: 2 }}>
              Abrir o leito
            </button>
          )}
        </>
      )}
    </div>
  );
}

export default function MapaView({ sb, onAbrirLeito }) {
  const [dados, setDados] = useState({ leitos: [], admSemLeito: [], incompleto: false, naoLeu: {} });
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const r = await carregarMapa(sb).catch(() => ({ leitos: [], admSemLeito: [], incompleto: true, naoLeu: {} }));
    setDados(r);
    setCarregando(false);
  }, [sb]);
  useEffect(() => { carregar(); }, [carregar]);

  const ocupados = dados.leitos.filter(l => l.prontuario);
  const comDia = ocupados.filter(l => l.dia);
  const emVm = comDia.filter(l => l.dia.vm).length;
  const semRegistro = ocupados.filter(l => l.admissao && !l.dia).length;
  const semAdmissao = dados.leitos.filter(l => l.semAdmissao);

  // 🔴 A OCUPAÇÃO SÓ APARECE SE OS LEITOS FORAM LIDOS. "0 de 10 ocupados"
  // numa leitura que falhou é a frase mais tranquilizadora e mais falsa
  // que esta tela poderia dizer.
  const leuLeitos = !dados.naoLeu.leitos;

  const oQueFaltou = [
    dados.naoLeu.leitos && "os leitos",
    dados.naoLeu.admissoes && "as admissões",
    dados.naoLeu.dias && "o registro do dia",
    dados.naoLeu.escalas && "as escalas",
    dados.naoLeu.infusoes && "as infusões",
    dados.naoLeu.ventilacoes && "a ventilação",
  ].filter(Boolean).join(", ");

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
        <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0, flex: "1 1 320px" }}>
          A unidade inteira numa tela. O cartão mostra o que decide conduta — dispositivo,
          consciência, dor em quem não relata, e o que está pendente.
        </p>
        <button onClick={carregar} disabled={carregando} style={cx.botaoVazio}>
          {carregando ? "Atualizando…" : "Atualizar"}
        </button>
      </div>

      <Falha quando={dados.incompleto} oQue={oQueFaltou || "parte dos dados da UTI"} />

      {/* Os números da unidade */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <Metrica label="Ocupação" valor={leuLeitos ? `${ocupados.length} / ${dados.leitos.length}` : null}
                 sub={leuLeitos ? "leitos ocupados agora" : "não deu para ler os leitos — e zero aqui seria mentira"} />
        <Metrica label="Em ventilação" valor={comDia.length ? emVm : null}
                 sub={comDia.length ? `de ${comDia.length} com registro de hoje` : "nenhum registro de hoje preenchido"} />
        <Metrica label="Sem registro hoje" valor={semRegistro || (ocupados.length ? 0 : null)}
                 cor={semRegistro ? NIVEL_COR.vermelho : undefined}
                 sub={semRegistro ? "cada um vira DIA CEGO no indicador do mês"
                   : ocupados.length ? `os ${ocupados.length} ocupados estão registrados`
                   : "nenhum leito ocupado — não há registro a conferir"} />
        <Metrica label="Fora do módulo" valor={semAdmissao.length || (leuLeitos ? 0 : null)}
                 cor={semAdmissao.length ? NIVEL_COR.vermelho : undefined}
                 sub="leito ocupado sem admissão na UTI" />
      </div>

      {/* 🔴 Os dois furos, em cima, porque não dão erro em lugar nenhum */}
      {semAdmissao.length > 0 && (
        <Nota cor={NIVEL_COR.vermelho}>
          <strong>{semAdmissao.length} leito(s) ocupado(s) sem admissão na UTI:</strong>{" "}
          {semAdmissao.map(l => `${l.leito} (${l.iniciais || "?"} · ${l.prontuario})`).join(", ")}.
          <br />
          Estes pacientes estão na unidade e <strong>fora de todo indicador</strong>: não geram
          dispositivo-dia, não têm bundle e não entram na taxa de mortalidade nem na permanência.
          Admita-os na aba <em>Admissão</em> para que passem a contar.
        </Nota>
      )}

      {dados.admSemLeito.length > 0 && (
        <Nota cor={NIVEL_COR.laranja}>
          <strong>{dados.admSemLeito.length} admissão(ões) aberta(s) sem leito na UTI:</strong>{" "}
          {dados.admSemLeito.map(a => `${a.iniciais || "?"} · ${a.prontuario}`).join(", ")}.
          <br />
          Provavelmente a alta foi dada no Giro de Leitos e a admissão da UTI não foi fechada.
          Enquanto ficar assim, o paciente continua contando paciente-dia todo dia, e a
          permanência média e a mortalidade da unidade saem erradas.
        </Nota>
      )}

      {/* Os cartões */}
      {!carregando && dados.leitos.length === 0 && !dados.incompleto && (
        <Nota>
          Nenhum leito com <code>setor = "UTI"</code> foi encontrado. A migração{" "}
          <code>migracao-uti.sql</code> cadastra UTI-01 a UTI-10 — se ela já rodou e a lista
          está vazia, confira o campo <em>setor</em> dos leitos no Giro de Leitos.
        </Nota>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 12 }}>
        {dados.leitos.map(l => <Cartao key={l.leito} leito={l} onAbrir={onAbrirLeito} />)}
      </div>
    </div>
  );
}
