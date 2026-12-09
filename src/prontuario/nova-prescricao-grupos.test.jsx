// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════
// A TELA DA PRESCRIÇÃO EM GRUPOS
//
// As contas estão provadas em prescricao-grupos.test.js; o banco, em
// supabase/prescricao-grupos.test.js. Aqui: o formulário de soro e de
// oxigênio mostra a vazão antes de adicionar, o item cai no grupo certo, e
// o que foi montado é o que vai para o rascunho.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { render, cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import NovaPrescricao from "./NovaPrescricao.jsx";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const MEDICO = { name: "Dra. Ana", nome: "Ana Souza", categoria: "medico", conselho: "CRM", registro_conselho: "12345" };

function abrir() {
  const chamadas = [];
  const sb = async (recurso, op = {}) => {
    const corpo = op.body ? JSON.parse(op.body) : null;
    chamadas.push({ recurso: String(recurso).split("?")[0], corpo });
    if (String(recurso).startsWith("pep_prescricao_rascunhos")) return [{ id: 50, base_prescricao_id: null, atualizado_em: "2026-12-06T10:00:00Z", ...corpo }];
    return [];
  };
  render(<NovaPrescricao sb={sb} episodio={{ id: 7, prontuario: "T1" }} currentUser={MEDICO} medById={{}} meds={[]}
    prescricaoAnterior={null} itensAnteriores={[]} onPronto={() => {}} onCancelar={() => {}} />);
  return { chamadas };
}
const mudar = (rotulo, valor) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });

describe("soro", () => {
  it("🔴 a vazão aparece calculada ANTES de adicionar", () => {
    abrir();
    mudar("Tipo", "solucao");
    mudar("Volume (mL)", "1000");
    mudar("Correr em", "12");
    expect(screen.getByRole("status", { name: "vazão calculada" }).textContent).toBe("= 83,3 mL/h · 28 gotas/min");
  });

  it("entra no grupo 'Soluções e medicamentos', com volume, tempo e vazão na linha", () => {
    abrir();
    mudar("Tipo", "solucao");
    mudar("Volume (mL)", "1000");
    mudar("Correr em", "12");
    fireEvent.click(screen.getByText("+ Adicionar"));
    expect(screen.getByText("Soluções e medicamentos")).toBeTruthy();
    expect(screen.getByText("1000 mL · EV · em 12 h · 83,3 mL/h · 28 gotas/min · 12/12h (2x)")).toBeTruthy();
  });

  it("sem tempo nem vazão não entra, e diz por quê", () => {
    abrir();
    mudar("Tipo", "solucao");
    mudar("Volume (mL)", "1000");
    fireEvent.click(screen.getByText("+ Adicionar"));
    expect(screen.getByRole("alert").textContent).toMatch(/volume e tempo, ou a vazão/);
    expect(screen.getByText("Nenhum item adicionado.")).toBeTruthy();
  });
});

describe("oxigênio", () => {
  it("cateter nasal: contínuo por padrão, no grupo Gasoterapia", () => {
    abrir();
    mudar("Tipo", "gasoterapia");
    expect(screen.getByLabelText("Frequência").value).toBe("Contínuo");
    mudar("Fluxo (L/min)", "2");
    mudar("SpO₂ alvo (%)", "92");
    fireEvent.click(screen.getByText("+ Adicionar"));
    expect(screen.getByText("Gasoterapia")).toBeTruthy();
    expect(screen.getByText("Oxigênio — cateter nasal")).toBeTruthy();
    expect(screen.getByText("2 L/min · alvo SpO₂ ≥ 92% · contínuo")).toBeTruthy();
  });

  it("Venturi troca fluxo por FiO₂ (as válvulas)", () => {
    abrir();
    mudar("Tipo", "gasoterapia");
    mudar("Dispositivo", "venturi");
    expect(screen.queryByLabelText("Fluxo (L/min)")).toBeNull();
    expect([...screen.getByLabelText("FiO₂ (%)").options].map(o => o.value)).toContain("28");
  });

  it("cateter a 8 L/min entra, mas avisa", () => {
    abrir();
    mudar("Tipo", "gasoterapia");
    mudar("Fluxo (L/min)", "8");
    mudar("SpO₂ alvo (%)", "92");
    fireEvent.click(screen.getByText("+ Adicionar"));
    expect(screen.getByText("Oxigênio — cateter nasal")).toBeTruthy();
    expect(document.body.textContent).toMatch(/acima de 6 L\/min/);
  });
});

describe("trocar de tipo", () => {
  it("🔴 de Gasoterapia para Cuidado não leva a via INAL nem o Contínuo", () => {
    abrir();
    mudar("Tipo", "gasoterapia");
    mudar("Tipo", "cuidado");
    expect(screen.getByLabelText("Via").value).toBe("VO");
    expect(screen.getByLabelText("Frequência").value).toBe("6/6h (4x)");
  });
});

describe("se necessário", () => {
  it("pede a condição — e ela vai para o item", () => {
    abrir();
    mudar("Tipo", "cuidado");
    fireEvent.change(screen.getByPlaceholderText(/mudança de decúbito/), { target: { value: "Compressa fria" } });
    mudar("Frequência", "Se necessário (SN)");
    mudar("Se necessário — quando?", "se T ≥ 37,8 °C");
    fireEvent.click(screen.getByText("+ Adicionar"));
    expect(document.body.textContent).toMatch(/SN: se T ≥ 37,8 °C/);
    expect(document.body.textContent).not.toMatch(/Se necessário (SN) · SN/);
  });
});

describe("🔴 o que foi montado é o que vai para o rascunho", () => {
  it("salvar leva volume, tempo, vazão e dispositivo", async () => {
    const { chamadas } = abrir();
    mudar("Tipo", "solucao");
    mudar("Volume (mL)", "1000");
    mudar("Correr em", "12");
    fireEvent.click(screen.getByText("+ Adicionar"));
    mudar("Tipo", "gasoterapia");
    mudar("Fluxo (L/min)", "2");
    mudar("SpO₂ alvo (%)", "92");
    fireEvent.click(screen.getByText("+ Adicionar"));
    fireEvent.click(screen.getByText("Salvar rascunho"));
    await waitFor(() => expect(chamadas.some(c => c.recurso === "pep_prescricao_rascunhos")).toBe(true));
    const { itens } = chamadas.find(c => c.recurso === "pep_prescricao_rascunhos").corpo;
    expect(itens[0]).toMatchObject({ tipo: "solucao", diluicao: "SF 0,9%", volume_ml: 1000, tempo_infusao_min: 720, vazao_ml_h: 83.3 });
    expect(itens[1]).toMatchObject({ tipo: "gasoterapia", o2_dispositivo: "cateter", o2_fluxo_l_min: 2, spo2_alvo: 92, continuo: true });
  });
});
