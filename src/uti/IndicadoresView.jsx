// ═══════════════════════════════════════════════════════════
// INDICADORES DA UTI — os dez da IN 4/2010
//
// É a tela que o módulo existe para produzir, e a que faz a diferença com o
// Tasy e com o MV.
//
// ── A DIFERENÇA, EM UMA FRASE ───────────────────────────────
//
// Nos outros sistemas o indicador é um RELATÓRIO montado no fim do mês: o
// denominador sai de uma consulta que ninguém audita, e o dia em que
// ninguém preencheu o checklist entra na conta como "dia sem dispositivo".
//
// Aqui o dia sem registro é DIA CEGO, e aparece com NOME E DATA no fim
// desta tela — porque "23 dias cegos" é resmungo de reunião, e
// "UTI-04, M.S.N., 14 de dezembro" é uma tarefa que alguém consegue fazer.
//
// ── POR QUE O NÚMERO APARECE MESMO COM BURACO ───────────────
//
// Esconder o indicador incompleto não ajuda a CCIH: ela precisa do número
// para hoje. Então ele aparece, com o selo de confiabilidade do lado e a
// cobertura em porcentagem. O que a tela nunca faz é deixar comparar com o
// mês passado sem dizer que os dois meses foram medidos diferente.
//
// ── E A MORTALIDADE ESTIMADA ────────────────────────────────
//
// Sai em branco, com o motivo escrito. Ela depende da equação de
// probabilidade do SAPS 3, cuja versão regional da América do Sul divergia
// no SINAL DO INTERCEPTO entre as fontes públicas. Esse número alimenta a
// razão de mortalidade padronizada — é como o hospital se compara com os
// outros. Um intercepto invertido não apareceria como erro: apareceria como
// um serviço que mata mais (ou menos) do que mata.
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useCallback, useMemo } from "react";
import { carregarPeriodo } from "./dados.js";
import { indicadoresDoPeriodo, diasSemRegistro, reinternacoes24h } from "./indicadores.js";
import { conformidadeDaUnidade, BUNDLES } from "./bundles.js";
import { todayStr } from "../util/datas.js";
import { cx, AZUL, NIVEL_COR, Falha, Metrica, Tag, Nota, fmtNum, fmtPct } from "./estilo.jsx";

/** Primeiro e último dia do mês de uma data. */
function mesDe(dia) {
  const [a, m] = dia.split("-");
  const ultimo = new Date(Number(a), Number(m), 0).getDate();
  return { de: `${a}-${m}-01`, ate: `${a}-${m}-${String(ultimo).padStart(2, "0")}` };
}

function LinhaIndicador({ ind }) {
  const temValor = ind.valor != null;
  const cor = !temValor ? "var(--text-muted)"
    : ind.confiavel ? "var(--text)"
    : NIVEL_COR.amarelo;
  return (
    <tr>
      <td style={{ ...cx.td, width: "40%" }}>
        <div style={{ fontWeight: 600, fontSize: 12.5 }}>{ind.nome}</div>
        {ind.nota && (
          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3, lineHeight: 1.45 }}>{ind.nota}</div>
        )}
      </td>
      <td style={{ ...cx.td, textAlign: "right", whiteSpace: "nowrap" }}>
        <span style={{ fontSize: 17, fontWeight: 800, color: cor }}>
          {temValor ? fmtNum(ind.valor, ind.unidade === "dias" ? 1 : ind.unidade.startsWith("por") ? 1 : 1) : "—"}
        </span>
        <span style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: 4 }}>{temValor ? ind.unidade : ""}</span>
      </td>
      <td style={{ ...cx.td, fontSize: 11.5, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
        {ind.numerador == null && ind.denominador == null
          ? "—"
          : `${ind.numerador ?? "—"} ÷ ${ind.denominador ?? "—"}`}
      </td>
      <td style={{ ...cx.td }}>
        {ind.valor == null && ind.diasCegos === 0
          ? <Tag cor="amarelo" titulo={ind.nota}>não calculado</Tag>
          : ind.confiavel
          ? <Tag cor="verde">sem buraco</Tag>
          : ind.diasCegos > 0
          ? <Tag cor="laranja" titulo={`${ind.diasCegos} dia(s) de internação sem registro diário. O numerador está incompleto.`}>
              {ind.diasCegos} dia(s) cego(s){ind.cobertura != null ? ` · ${fmtPct(ind.cobertura * 100)} de cobertura` : ""}
            </Tag>
          : <Tag cor="amarelo">sem base para calcular</Tag>}
      </td>
    </tr>
  );
}

export default function IndicadoresView({ sb }) {
  const inicial = mesDe(todayStr());
  const [de, setDe] = useState(inicial.de);
  const [ate, setAte] = useState(inicial.ate);
  const [dados, setDados] = useState({ admissoes: [], dias: [], infeccoes: [], incompleto: false });
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const r = await carregarPeriodo(sb, de, ate).catch(() => ({ admissoes: [], dias: [], infeccoes: [], incompleto: true }));
    setDados(r);
    setCarregando(false);
  }, [sb, de, ate]);
  useEffect(() => { carregar(); }, [carregar]);

  const resultado = useMemo(
    () => indicadoresDoPeriodo({ admissoes: dados.admissoes, dias: dados.dias, infeccoes: dados.infeccoes, de, ate }),
    [dados, de, ate],
  );
  const cegos = useMemo(() => diasSemRegistro(dados.admissoes, dados.dias, de, ate), [dados, de, ate]);
  const reint = useMemo(() => reinternacoes24h(dados.admissoes, de, ate), [dados.admissoes, de, ate]);

  // Conformidade de bundle, por bundle. Entra na mesma tela porque é a
  // outra metade da conversa: o indicador diz QUE a infecção aconteceu, o
  // bundle diz O QUE deixou de ser feito.
  const conformidades = useMemo(() => {
    const regs = dados.dias.map(d => ({ dia_registro: d, respostas: d.bundles || {} }));
    return BUNDLES.map(b => conformidadeDaUnidade(regs, b.chave)).filter(Boolean);
  }, [dados.dias]);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
        <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0, flex: "1 1 280px" }}>
          Os dez indicadores que a IN 4/2010 cobra todo mês. O denominador vem da admissão; o
          numerador, do registro diário. Dia sem registro é dia cego, e aparece nomeado no fim.
        </p>
        <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span style={cx.rotulo}>De</span>
          <input type="date" value={de} onChange={e => setDe(e.target.value)} style={cx.input} />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span style={cx.rotulo}>Até</span>
          <input type="date" value={ate} onChange={e => setAte(e.target.value)} style={cx.input} />
        </label>
        <button onClick={carregar} disabled={carregando} style={cx.botaoVazio}>
          {carregando ? "Calculando…" : "Atualizar"}
        </button>
      </div>

      <Falha quando={dados.incompleto} oQue="parte das admissões, dos registros diários ou dos casos do SCIH" />

      {/* 🔴 A falha do SCIH é especial e merece aviso próprio: sem ela, toda
          densidade de incidência sai com numerador ZERO e denominador cheio
          — "zero infecção", que é a mentira mais confortável do painel. */}
      {dados.scihNaoLeu && (
        <Nota cor={NIVEL_COR.vermelho}>
          <strong>Não deu para ler os casos do SCIH.</strong> As três densidades de incidência
          abaixo estão com <strong>numerador zero por falta de leitura</strong>, não por
          ausência de infecção. Não leia &ldquo;0 por 1.000&rdquo; como resultado.
        </Nota>
      )}

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <Metrica label="Paciente-dia" valor={resultado.pacienteDias || null}
                 sub="vem da admissão — não depende de ninguém preencher" />
        <Metrica label="Saídas no período" valor={resultado.saidas || null} sub="altas, óbitos e transferências" />
        <Metrica label="Dias cegos" valor={resultado.diasCegos}
                 cor={resultado.diasCegos ? NIVEL_COR.vermelho : NIVEL_COR.verde}
                 sub={resultado.diasCegos ? "dias de internação sem registro diário" : "todo dia de internação tem registro"} />
        <Metrica label="Cobertura" valor={resultado.cobertura == null ? null : fmtPct(resultado.cobertura * 100)}
                 cor={resultado.cobertura === 1 ? NIVEL_COR.verde : resultado.cobertura != null && resultado.cobertura < 0.9 ? NIVEL_COR.vermelho : NIVEL_COR.amarelo}
                 sub="quanto dos paciente-dia tem registro" />
      </div>

      {/* Os dez indicadores */}
      <div style={cx.card}>
        <div style={{ ...cx.rotulo, marginBottom: 8 }}>Indicadores obrigatórios — IN 4/2010 (Anvisa)</div>
        <div style={{ overflowX: "auto" }}>
          <table style={cx.tabela}>
            <thead>
              <tr>
                <th style={cx.th}>Indicador</th>
                <th style={{ ...cx.th, textAlign: "right" }}>Valor</th>
                <th style={cx.th}>Num ÷ Den</th>
                <th style={cx.th}>Confiabilidade</th>
              </tr>
            </thead>
            <tbody>
              {resultado.lista.map(i => <LinhaIndicador key={i.nome} ind={i} />)}
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 10, lineHeight: 1.5 }}>
          Paciente-dia conta o dia da <strong>admissão</strong> e não conta o dia da{" "}
          <strong>alta</strong> (convenção dos Critérios Nacionais de IRAS). Internação e alta no
          mesmo dia contam 1. Quem conta as duas pontas infla o denominador em um dia por
          paciente, e numa UTI de 10 leitos com permanência média de 5 dias isso é 20% de erro
          para baixo em toda densidade de incidência.
        </div>
      </div>

      {/* Conformidade de bundle */}
      <div style={cx.card}>
        <div style={{ ...cx.rotulo, marginBottom: 8 }}>Conformidade dos bundles — tudo ou nada por leito-dia</div>
        <div style={{ overflowX: "auto" }}>
          <table style={cx.tabela}>
            <thead>
              <tr>
                <th style={cx.th}>Bundle</th>
                <th style={{ ...cx.th, textAlign: "right" }}>Conformidade</th>
                <th style={cx.th}>Leito-dias</th>
                <th style={cx.th}>O que mais falha</th>
              </tr>
            </thead>
            <tbody>
              {conformidades.map(c => (
                <tr key={c.bundle.chave}>
                  <td style={cx.td}>
                    <div style={{ fontWeight: 600, fontSize: 12.5 }}>{c.bundle.nome}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{c.bundle.sub}</div>
                  </td>
                  <td style={{ ...cx.td, textAlign: "right", whiteSpace: "nowrap" }}>
                    <span style={{
                      fontSize: 17, fontWeight: 800,
                      color: c.percentual == null ? "var(--text-muted)"
                        : c.percentual >= 95 ? NIVEL_COR.verde
                        : c.percentual >= 80 ? NIVEL_COR.amarelo : NIVEL_COR.vermelho,
                    }}>{c.percentual == null ? "—" : `${c.percentual}%`}</span>
                  </td>
                  <td style={{ ...cx.td, fontSize: 11.5, color: "var(--text-muted)" }}>
                    {c.leitoDiasAvaliados} avaliado(s) de {c.leitoDiasAplicaveis} aplicável(is)
                    {c.incompletos > 0 && (
                      <div style={{ color: NIVEL_COR.amarelo, marginTop: 2 }}>
                        {c.incompletos} incompleto(s) ficaram FORA da conta
                      </div>
                    )}
                  </td>
                  <td style={{ ...cx.td, fontSize: 11.5 }}>
                    {c.maioresFalhas.length === 0
                      ? <span style={{ color: "var(--text-muted)" }}>—</span>
                      : c.maioresFalhas.slice(0, 2).map(f => (
                          <div key={f.chave} style={{ marginBottom: 2 }}>
                            <strong>{f.n}×</strong> {f.rotulo}
                          </div>
                        ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 10, lineHeight: 1.5 }}>
          Bundle é pacote: cumprir 5 de 7 não dá 71% do benefício, dá quase nada. Então a conta é
          <strong> tudo ou nada por leito-dia</strong>, nunca média de percentual por item —
          ninguém recebe &ldquo;85% de bundle&rdquo;. Item marcado <em>N/A</em> sai do
          denominador (cabeceira a 30° não se aplica a paciente em prona, e contar como falha
          puniria o cuidado correto); item <strong>em branco</strong> não sai, e tira o leito-dia
          inteiro da conta.
        </div>
      </div>

      {/* Reinternações, nominais */}
      {reint.length > 0 && (
        <div style={cx.card}>
          <div style={{ ...cx.rotulo, marginBottom: 8 }}>
            Reinternações em menos de 24 h — {reint.length} no período
          </div>
          <table style={cx.tabela}>
            <thead>
              <tr>
                <th style={cx.th}>Paciente</th>
                <th style={cx.th}>Saiu</th>
                <th style={cx.th}>Voltou</th>
                <th style={{ ...cx.th, textAlign: "right" }}>Horas fora</th>
                <th style={cx.th}>Leito</th>
              </tr>
            </thead>
            <tbody>
              {reint.map((r, i) => (
                <tr key={i}>
                  <td style={cx.td}>{r.iniciais || "?"} <span style={{ color: "var(--text-muted)", fontSize: 11.5 }}>· {r.prontuario}</span></td>
                  <td style={{ ...cx.td, fontSize: 12 }}>{new Date(r.saiuEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                  <td style={{ ...cx.td, fontSize: 12 }}>{new Date(r.voltouEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                  <td style={{ ...cx.td, textAlign: "right", fontWeight: 700 }}>{fmtNum(r.horas, 1)}</td>
                  <td style={cx.td}>{r.leito || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 8, lineHeight: 1.5 }}>
            Voltar à UTI no mesmo dia costuma significar que o paciente saiu cedo demais — é
            medida da qualidade da alta, não da gravidade. Aparece <strong>nome por nome</strong>
            {" "}porque contagem de reinternação não faz ninguém agir.
          </div>
        </div>
      )}

      {/* 🔴 OS DIAS CEGOS, COM NOME E DATA */}
      <div style={{
        ...cx.card,
        borderColor: cegos.length ? `color-mix(in srgb, ${NIVEL_COR.vermelho} 40%, var(--border))` : undefined,
      }}>
        <div style={{ ...cx.rotulo, marginBottom: 8, color: cegos.length ? NIVEL_COR.vermelho : undefined }}>
          Dias cegos — os buracos, com nome e data
        </div>
        {cegos.length === 0 ? (
          /* 🔴 Sem paciente-dia no período não há dia cego porque não há DIA
             NENHUM, e dizer "todo dia tem registro" aqui seria elogiar o
             vazio — a frase é lida como "a unidade está em ordem". */
          !resultado.pacienteDias ? (
            <div style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.55 }}>
              Não há dia cego porque <strong>não há paciente-dia no período</strong> — nenhuma
              internação na UTI entre as duas datas, ou as admissões não foram lidas. Isto{" "}
              <strong>não</strong> diz que o registro está em ordem: diz que não há o que
              conferir.
            </div>
          ) : (
            <div style={{ fontSize: 13, color: NIVEL_COR.verde }}>
              Nenhum. Os {resultado.pacienteDias} paciente-dia do período têm registro diário —
              os indicadores acima estão com o numerador completo.
            </div>
          )
        ) : (
          <>
            <div style={{ fontSize: 12.5, marginBottom: 10, lineHeight: 1.55 }}>
              <strong>{cegos.length} par(es) paciente × dia</strong> sem registro diário. Cada um
              deixou de contar dispositivo-dia, e por isso cada densidade de incidência acima
              está mais alta do que a realidade e cada taxa de utilização está mais baixa.
            </div>
            <div style={{ maxHeight: 260, overflowY: "auto" }}>
              <table style={cx.tabela}>
                <thead>
                  <tr>
                    <th style={cx.th}>Dia</th>
                    <th style={cx.th}>Leito</th>
                    <th style={cx.th}>Paciente</th>
                  </tr>
                </thead>
                <tbody>
                  {cegos.map((c, i) => (
                    <tr key={i}>
                      <td style={{ ...cx.td, whiteSpace: "nowrap" }}>{c.dia.split("-").reverse().join("/")}</td>
                      <td style={cx.td}>{c.leito || "—"}</td>
                      <td style={cx.td}>{c.iniciais || "?"} <span style={{ color: "var(--text-muted)", fontSize: 11.5 }}>· {c.prontuario}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 10, lineHeight: 1.5 }}>
              A lista existe em vez de um número porque &ldquo;{cegos.length} dias cegos&rdquo; é
              resmungo de reunião, e &ldquo;{cegos[0].leito || "UTI-0x"},{" "}
              {cegos[0].iniciais || "?"}, {cegos[0].dia.split("-").reverse().join("/")}&rdquo; é uma
              tarefa que alguém consegue fazer.
            </div>
          </>
        )}
      </div>

      <Nota cor={AZUL}>
        <strong>Por que a mortalidade estimada sai em branco.</strong> Ela depende da equação de
        probabilidade do SAPS 3. A versão regional da América do Sul divergia no{" "}
        <strong>sinal do intercepto</strong> entre as fontes públicas consultadas, e esse número
        alimenta a razão de mortalidade padronizada — é como o hospital se compara com os outros.
        Um intercepto invertido não apareceria como erro: apareceria como um serviço que mata
        mais (ou menos) do que mata. O <em>escore</em> do SAPS 3 é registrado na admissão e serve
        ao benchmarking da AMIB; a <em>probabilidade</em> entra quando alguém conferir a equação
        no artigo original (Moreno, 2005).
      </Nota>
    </div>
  );
}
