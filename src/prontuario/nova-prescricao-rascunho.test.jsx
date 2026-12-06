// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════
// A TELA DA PRESCRIÇÃO "SEM LIBERAR"
//
// O banco é provado em supabase/prescricao-rascunho.test.js (PGlite, RLS).
// Aqui é a tela: ela abre no rascunho que existe, copia a anterior sem
// dobrar item, e — 🔴 o caso que importa — NÃO chama a liberação quando
// outra prescrição foi liberada enquanto o rascunho estava aberto.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { render, cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import NovaPrescricao from "./NovaPrescricao.jsx";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const MEDICO = { name: "Dra. Ana", nome: "Ana Souza", categoria: "medico", conselho: "CRM", registro_conselho: "12345" };
const EP = { id: 7, prontuario: "T1" };
const P1 = { id: 1, data_referencia: "2026-12-05", assinada_em: "2026-12-05T08:00:00Z" };
const P2 = { id: 2, data_referencia: "2026-12-06", assinada_em: "2026-12-06T09:00:00Z", substitui_id: 1, prescritor_nome: "Dr. Beto" };
const ATIVO = { id: 10, prescricao_id: 1, tipo: "medicamento", medicamento_id: 3, descricao: "Dipirona 500 mg",
  dose: "500 mg", dose_valor: 500, dose_unidade: "mg", via: "EV", frequencia: "6/6h (4x)", estado: "ativo" };

/** Um banco de mentira que anota cada chamada. */
function banco({ prescricoesAgora = [P1] } = {}) {
  const chamadas = [];
  let proximo = 50;
  const sb = async (recurso, op = {}) => {
    const tabela = String(recurso).split("?")[0];
    chamadas.push({ tabela, metodo: op.method || "GET", corpo: op.body ? JSON.parse(op.body) : null });
    if (tabela === "pep_prescricao_rascunhos") {
      const corpo = op.body ? JSON.parse(op.body) : {};
      return [{ id: corpo.id || proximo++, base_prescricao_id: 1, atualizado_em: "2026-12-06T10:00:00Z", ...corpo }];
    }
    if (tabela === "pep_prescricoes") return prescricoesAgora;
    if (tabela === "rpc/pep_liberar_prescricao") return { prescricao_id: 99, itens: 1 };
    return [];
  };
  return { sb, chamadas };
}

function abrir(props = {}) {
  const b = banco(props.bancoOpcoes);
  const onPronto = vi.fn();
  render(<NovaPrescricao sb={b.sb} episodio={EP} currentUser={MEDICO} medById={{}} meds={[]}
    prescricaoAnterior={P1} itensAnteriores={[ATIVO]} onPronto={onPronto} onCancelar={() => {}} {...props} />);
  return { ...b, onPronto };
}

describe("abrir", () => {
  it("sem rascunho: prescrição nova, já dizendo que é rascunho e só do autor", () => {
    abrir();
    expect(screen.getByText("Nova prescrição")).toBeTruthy();
    expect(screen.getByText(/RASCUNHO · só você vê/)).toBeTruthy();
  });

  it("com rascunho: abre NELE, com os itens que estavam lá", () => {
    abrir({ rascunho: { id: 5, tipo: "medica", itens: [{ descricao: "Omeprazol 20 mg", dose: "20 mg", via: "VO", frequencia: "1x/dia" }], atualizado_em: "2026-12-06T10:00:00Z", base_prescricao_id: 1 } });
    expect(screen.getByText("Prescrição sem liberar")).toBeTruthy();
    expect(screen.getByText("Omeprazol 20 mg")).toBeTruthy();
    expect(screen.getByText("Descartar rascunho")).toBeTruthy();
  });
});

describe("copiar a anterior", () => {
  it("traz os itens ativos marcados para revisão, e o segundo clique não dobra", () => {
    abrir();
    const botao = screen.getByText(/Copiar prescrição anterior \(1 item ativo\)/);
    fireEvent.click(botao);
    expect(screen.getByText("Dipirona 500 mg")).toBeTruthy();
    expect(screen.getByText(/COPIADO · revise/)).toBeTruthy();
    expect(screen.getByText(/Revise dose, via e duração/)).toBeTruthy();
    expect(screen.getByText(/da prescrição de 05\/12\/2026/)).toBeTruthy();
    fireEvent.click(botao);
    expect(screen.getAllByText("Dipirona 500 mg")).toHaveLength(1);
    expect(screen.getByText(/já estão neste rascunho/)).toBeTruthy();
  });

  it("sem prescrição anterior, o botão não existe", () => {
    abrir({ itensAnteriores: [], prescricaoAnterior: null });
    expect(screen.queryByText(/Copiar prescrição anterior/)).toBeNull();
  });
});

describe("liberar", () => {
  it("salva o rascunho, confere a vigente e libera — nessa ordem", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { chamadas, onPronto } = abrir();
    fireEvent.click(screen.getByText(/Copiar prescrição anterior/));
    fireEvent.click(screen.getByText(/^Liberar prescrição/));
    await waitFor(() => expect(onPronto).toHaveBeenCalled());
    expect(chamadas.map(c => `${c.metodo} ${c.tabela}`)).toEqual([
      "POST pep_prescricao_rascunhos", "GET pep_prescricoes", "POST rpc/pep_liberar_prescricao",
    ]);
    // a assinatura vai com conselho e registro (CFM 2.299/2021)
    expect(chamadas[2].corpo).toMatchObject({ p_rascunho_id: 50, p_conselho: "CRM", p_registro_conselho: "12345" });
  });

  it("🔴 outra prescrição liberada no meio: NÃO libera, mostra quem liberou e quando", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { chamadas, onPronto } = abrir({ bancoOpcoes: { prescricoesAgora: [P1, P2] } });
    fireEvent.click(screen.getByText(/Copiar prescrição anterior/));
    fireEvent.click(screen.getByText(/^Liberar prescrição/));
    await screen.findByText(/Outra prescrição foi liberada enquanto este rascunho estava aberto/);
    expect(screen.getByText("Dr. Beto")).toBeTruthy();
    expect(chamadas.some(c => c.tabela === "rpc/pep_liberar_prescricao")).toBe(false);
    expect(onPronto).not.toHaveBeenCalled();
  });

  it("não conseguir ler a vigente agora também NÃO libera", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { chamadas, onPronto } = abrir({ bancoOpcoes: { prescricoesAgora: null } });
    fireEvent.click(screen.getByText(/Copiar prescrição anterior/));
    fireEvent.click(screen.getByText(/^Liberar prescrição/));
    await screen.findByText(/Não consegui conferir a prescrição atual/);
    expect(chamadas.some(c => c.tabela === "rpc/pep_liberar_prescricao")).toBe(false);
    expect(onPronto).not.toHaveBeenCalled();
  });
});
