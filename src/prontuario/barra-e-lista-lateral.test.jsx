// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════
// A LISTA LATERAL PARA ABAIXO DA BARRA — SEJA QUAL FOR A ALTURA DELA
//
// 🔴 O defeito: a lista lateral ficava presa a 74 px do topo, número fixo.
// A 770 px de largura a barra quebra em linhas (os selos descem), media
// 106 px e cobria o topo da lista. Agora a barra publica a própria altura
// numa variável CSS no elemento pai, e a lista para abaixo dela.
//
// O jsdom não desenha (altura 0, sem ResizeObserver): aqui se prova o
// ENCAIXE — quem publica, onde, e que a lista lê a variável. A medida real
// foi conferida no navegador, a 770 e a 1440 px.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { render, cleanup, screen } from "@testing-library/react";
import { BarraDoPaciente, NavLateral, VAR_ALTURA_BARRA } from "./LayoutLateral.jsx";

afterEach(cleanup);

function Tela({ comBarra = true }) {
  return (
    <div data-testid="pai">
      {comBarra && <BarraDoPaciente prontuario="T9035" iniciais="M.P.R." alergia={{ estado: "sem_registro" }} />}
      <div><NavLateral aba="resumo" onAba={() => {}} contagens={{}} pendencias={{}} /></div>
    </div>
  );
}

describe("🔴 a lista lateral e a barra do paciente", () => {
  it("a barra publica a altura dela no elemento pai", () => {
    render(<Tela />);
    expect(screen.getByTestId("pai").style.getPropertyValue(VAR_ALTURA_BARRA)).toMatch(/^\d+px$/);
  });

  it("🔴 a lista para abaixo da altura MEDIDA, não de um número fixo", () => {
    render(<Tela />);
    const top = screen.getByRole("navigation", { name: "Itens do prontuário" }).style.top;
    expect(top).toContain(`var(${VAR_ALTURA_BARRA}`);
    expect(top).not.toBe("74px");
  });

  it("a barra saindo da tela leva a variável junto", () => {
    const { rerender } = render(<Tela />);
    rerender(<Tela comBarra={false} />);
    expect(screen.getByTestId("pai").style.getPropertyValue(VAR_ALTURA_BARRA)).toBe("");
  });
});
