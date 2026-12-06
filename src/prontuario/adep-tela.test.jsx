// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════
// A TELA DA ADEP
//
// As regras da grade estão provadas em adep.test.js. Aqui: o clique na
// dose grava a administração DAQUELA dose (com o elo), a gravação que não
// volta não vira "feito", e — 🔴 — sem administrações lidas não há clique.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { render, cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import Adep from "./Adep.jsx";
import { FALHA } from "../util/leitura.js";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const h = (dia, hora, min = 0) => new Date(2026, 11, dia, hora, min);
const PRESC = { id: 9, data_referencia: "2026-12-06", inicio_em: h(6, 7).toISOString() };
const ITEM = { id: 1, prescricao_id: 9, descricao: "Ceftriaxona 1 g", dose: "1 g", via: "EV", frequencia: "12/12h (2x)", frequencia_dia: 2 };
const APRAZ = [{ id: 101, item_id: 1, previsto_para: h(6, 8).toISOString() }, { id: 102, item_id: 1, previsto_para: h(6, 20).toISOString() }];
const EP = { id: 42, prontuario: "T9035" };
const USER = { name: "Enf. Bia", categoria: "enfermeiro", conselho: "COREN", registro_conselho: "1" };

function abrir({ adms = [], resposta = [{ id: 1 }] } = {}) {
  const chamadas = [];
  const sb = async (recurso, op = {}) => { chamadas.push({ recurso, corpo: op.body ? JSON.parse(op.body) : null }); return resposta; };
  const onOk = vi.fn();
  render(<Adep itens={[ITEM]} presc={PRESC} aprazamentos={APRAZ} adms={adms} ep={EP}
    canEdit={true} sb={sb} user={USER} onOk={onOk} agora={h(6, 10)} />);
  return { chamadas, onOk };
}

describe("a grade", () => {
  it("mostra a dose atrasada e a pendente, cada uma na sua hora", () => {
    abrir();
    expect(screen.getByText("08:00 ⚠")).toBeTruthy();
    expect(screen.getByText("20:00")).toBeTruthy();
    expect(screen.getByText("1 atrasada(s)")).toBeTruthy();
    expect(screen.getByText("APRAZADO")).toBeTruthy();
  });

  it("a dose administrada não é botão", () => {
    abrir({ adms: [{ id: 5, item_id: 1, aprazamento_id: 101, status: "administrado", administrado_em: h(6, 8, 10).toISOString() }] });
    expect(screen.getByText("08:00 ✓").tagName).toBe("SPAN");
  });
});

describe("registrar da grade", () => {
  it("🔴 grava a administração DAQUELA dose, com o elo para ela", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { chamadas, onOk } = abrir();
    fireEvent.click(screen.getByText("08:00 ⚠"));
    await waitFor(() => expect(onOk).toHaveBeenCalled());
    expect(chamadas[0].recurso).toBe("pep_administracoes");
    expect(chamadas[0].corpo).toMatchObject({ item_id: 1, aprazamento_id: 101, previsto_para: h(6, 8).toISOString(), status: "administrado", episodio_id: 42 });
  });

  it("gravação que não volta NÃO vira feito — e diz para conferir antes de repetir", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { onOk } = abrir({ resposta: null });
    fireEvent.click(screen.getByText("08:00 ⚠"));
    await screen.findByText(/Não consegui confirmar o registro da dose das 08:00/);
    expect(onOk).not.toHaveBeenCalled();
  });

  it("cancelar a confirmação não grava nada", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const { chamadas } = abrir();
    fireEvent.click(screen.getByText("08:00 ⚠"));
    expect(chamadas).toHaveLength(0);
  });
});

describe("🔴 administrações que não foram lidas", () => {
  it("avisa, não diz 'atrasada', e não há o que clicar", () => {
    abrir({ adms: FALHA });
    expect(screen.getByRole("alert").textContent).toMatch(/NÃO sabe quais doses já foram dadas/);
    expect(screen.queryByText("08:00 ⚠")).toBeNull();
    expect(screen.getByText("08:00 ?").tagName).toBe("SPAN");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});

describe("🔴 a dose de daqui a muitas horas", () => {
  it("não é botão — um clique errado registraria a dose da noite às 10h", () => {
    abrir();
    expect(screen.getByText("20:00").tagName).toBe("SPAN");
    expect(screen.getByText("20:00").title).toMatch(/abre 4 h antes/);
  });
});
