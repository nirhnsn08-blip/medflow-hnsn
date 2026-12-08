// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════
// A TELA DO GRÁFICO DE TENDÊNCIA DOS SINAIS VITAIS
//
// A regra está provada em sinais-grafico.test.js. Aqui, o que só a tela
// pode errar: a leitura que falhou vira aviso (e não "nenhuma aferição"),
// o buraco INTERROMPE a linha desenhada, o O₂ aparece no ponto, e o balão
// diz hora local, valor e quem aferiu.
//
// ⚠️ O jsdom não tem layout: o `ResponsiveContainer` mede 0 × 0 e não
// desenha nada — um teste de "a linha interrompe" passaria sem linha
// nenhuma. O boneco abaixo troca SÓ o container por um de tamanho fixo; o
// `LineChart`, a `Line` e o `connectNulls` são os de verdade.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import GraficoSinais, { BalaoSinais } from "./GraficoSinais.jsx";
import { PAINEIS, montarPontos } from "./sinais-grafico.js";
import { FALHA } from "../util/leitura.js";

vi.mock("recharts", async importOriginal => {
  const real = await importOriginal();
  const { createElement, cloneElement } = await import("react");
  return {
    ...real,
    ResponsiveContainer: ({ children, height }) =>
      createElement("div", { "data-boneco": "container" }, cloneElement(children, { width: 600, height })),
  };
});

afterEach(cleanup);

const AGORA = new Date(2026, 11, 7, 10, 0);
const horasAtras = h => new Date(AGORA.getTime() - h * 3600000).toISOString();
const linha = (over = {}) => ({
  id: 1, pa_sist: null, pa_diast: null, pam: null, fc: null, fr: null, temp: null, spo2: null,
  consciencia: "A", o2_suplementar: false, profissional_nome: "Enf. Bia", aferido_em: horasAtras(1), ...over,
});
const EP = { id: 42, prontuario: "T1", admissao_em: horasAtras(200) };

const abrir = (serie, extra = {}) => render(<GraficoSinais serie={serie} episodio={EP} agora={AGORA} {...extra} />);
const painelDe = (container, id) => container.querySelector(`[data-painel="${id}"]`);

describe("🔴 leitura que falhou", () => {
  it("avisa, e não desenha gráfico nem diz 'nenhuma aferição'", () => {
    const { container } = abrir([], { ilegivel: true });
    expect(screen.getByRole("alert").textContent).toMatch(/Não foi possível ler as aferições de sinais vitais/);
    expect(screen.queryByText(/Nenhuma aferição/)).toBeNull();
    expect(container.querySelector("svg")).toBeNull();
  });

  it("a lista marcada FALHA também é falha, mesmo sem o aviso explícito", () => {
    abrir(FALHA);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByText(/Nenhuma aferição/)).toBeNull();
  });
});

describe("estado vazio", () => {
  it("sem aferição nenhuma: diz isso, sem gráfico", () => {
    const { container } = abrir([]);
    expect(screen.getByText(/Nenhuma aferição registrada nesta internação/)).toBeTruthy();
    expect(container.querySelector("svg")).toBeNull();
  });

  it("sem aferição no período: diz o período e quando foi a última — e o período maior mostra", () => {
    const { container } = abrir([linha({ fc: 80, aferido_em: horasAtras(100) })]);
    const aviso = screen.getByText(/Nenhuma aferição nas últimas 72 h/);
    expect(aviso.textContent).toMatch(/A última foi em/);
    expect(container.querySelector("svg")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "7 dias" }));
    expect(screen.queryByText(/Nenhuma aferição nas/)).toBeNull();
    expect(painelDe(container, "fc").querySelector("svg")).toBeTruthy();
  });
});

describe("o desenho", () => {
  const serie = [
    linha({ id: 1, fc: 80, spo2: 97, pa_sist: 120, aferido_em: horasAtras(6) }),
    linha({ id: 2, fc: 92, spo2: 96, pa_sist: 118, aferido_em: horasAtras(4) }),
    linha({ id: 3, spo2: 95, pa_sist: 115, aferido_em: horasAtras(3) }),            // sem FC
    linha({ id: 4, fc: 118, spo2: 94, pa_sist: 110, o2_suplementar: true, aferido_em: horasAtras(1) }),
  ];

  it("🔴 aferição sem FC interrompe a linha — não liga os vizinhos e não desce a zero", () => {
    const { container } = abrir(serie);
    const fc = painelDe(container, "fc");
    const curva = fc.querySelector(".recharts-line-curve");
    expect(curva).toBeTruthy();
    // Dois trechos: (80 → 92) e (118). Um trecho só = interpolou; e com
    // o zero seriam quatro pontos numa linha contínua.
    expect((curva.getAttribute("d").match(/M/g) || []).length).toBe(2);
    expect(fc.querySelectorAll(".recharts-line-dot").length).toBe(3);
    expect(fc.textContent).toMatch(/sem registro em 1 de 4 — a linha interrompe/);
  });

  it("parâmetro sem nenhum valor no período: o painel diz, não desenha eixo vazio", () => {
    const { container } = abrir(serie);
    const fr = painelDe(container, "fr");
    expect(fr.textContent).toMatch(/FR \(irpm\) — sem registro nas últimas 72 h/);
    expect(fr.querySelector("svg")).toBeNull();
  });

  it("a SpO₂ medida em O₂ suplementar é marcada no ponto, e a legenda explica", () => {
    const { container } = abrir(serie);
    const spo2 = painelDe(container, "spo2");
    expect(spo2.querySelectorAll(".ponto-o2").length).toBe(1);
    expect(spo2.querySelectorAll(".ponto-ar").length).toBe(3);
    expect(screen.getByText(/sobre o ponto = aferição em O₂ suplementar/)).toBeTruthy();
  });

  it("o fundo de faixas está desenhado", () => {
    const { container } = abrir(serie);
    expect(painelDe(container, "fc").querySelectorAll(".recharts-reference-area").length).toBeGreaterThan(0);
  });

  it("trocar o período recorta: em 24 h, 4 aferições; com uma antiga, 72 h conta 5", () => {
    abrir([...serie, linha({ id: 5, fc: 70, aferido_em: horasAtras(30) })]);
    expect(screen.getByText(/5 aferições nas últimas 72 h/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "24 h" }));
    expect(screen.getByText(/4 aferições nas últimas 24 h/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "24 h" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("o balão", () => {
  const fc = PAINEIS.find(p => p.id === "fc");
  const spo2 = PAINEIS.find(p => p.id === "spo2");
  const balao = (ponto, painel) =>
    render(<BalaoSinais active payload={[{ payload: ponto }]} painel={painel} />).container.textContent;

  it("🔴 hora LOCAL (o banco grava UTC), valor, pontos do NEWS e quem aferiu", () => {
    const [p] = montarPontos([linha({ fc: 120, aferido_em: "2026-12-07T01:30:00Z" })]);
    const txt = balao(p, fc);
    expect(txt).toMatch(/06\/12\/2026 22:30/);
    expect(txt).toMatch(/FC: 120 bpm · 2 pontos no NEWS/);
    expect(txt).toMatch(/Aferido por Enf\. Bia/);
  });

  it("parâmetro que faltou diz 'não aferido' — nunca 0", () => {
    const [p] = montarPontos([linha({ spo2: 97 })]);
    const txt = balao(p, fc);
    expect(txt).toMatch(/FC: não aferido/);
    expect(txt).not.toMatch(/FC: 0/);
  });

  it("O₂ com dispositivo e fluxo; quem não se identificou aparece como tal", () => {
    const [p] = montarPontos([linha({ spo2: 94, o2_suplementar: true, o2_dispositivo: "cateter", o2_fluxo: 2, profissional_nome: null, usuario: null })]);
    const txt = balao(p, spo2);
    expect(txt).toMatch(/Em O₂ suplementar — Cateter nasal 2 L\/min/i);
    expect(txt).toMatch(/profissional não identificado/);
  });
});

describe("🔴 dentro do prontuário: a falha da carga chega ao gráfico", () => {
  // A série chega ao gráfico DEPOIS de `serieSinaisVitais`, que filtra — e
  // a marca FALHA não sobrevive a filtro. Se o prontuário não perguntar
  // antes, o gráfico recebe uma lista vazia comum e diz "nenhuma aferição".
  const sbCom = ({ sinais }) => async (caminho) => {
    const tabela = String(caminho).split("?")[0];
    if (tabela === "pep_episodios") return [{ id: 7, prontuario: "T1", status: "aberto", admissao_em: horasAtras(48), leito: "101" }];
    if (tabela === "pep_sinais_vitais") return sinais();
    return [];
  };
  const abrirProntuario = async (sb) => {
    const { default: ProntuarioInternado } = await import("./ProntuarioInternado.jsx");
    render(<ProntuarioInternado sb={sb} prontuario="T1" currentUser={{ name: "Enf. Bia", role: "adm_master" }} canEdit={false} />);
    fireEvent.click(await screen.findByText("Sinais vitais"));
  };

  it("leitura que estourou: a série e o gráfico avisam, e ninguém diz 'nenhuma aferição'", async () => {
    await abrirProntuario(sbCom({ sinais: () => { throw new Error("rede caiu"); } }));
    expect(await screen.findByText(/O gráfico não é desenhado sem elas/)).toBeTruthy();
    expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/Nenhuma aferição/)).toBeNull();
  });

  it("leitura que voltou vazia: aí sim, nenhuma aferição", async () => {
    await abrirProntuario(sbCom({ sinais: () => [] }));
    expect(await screen.findByText(/O gráfico começa na primeira aferição/)).toBeTruthy();
    expect(screen.queryByText(/Não foi possível ler/)).toBeNull();
  });
});
