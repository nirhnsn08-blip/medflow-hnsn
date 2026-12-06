// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════
// 🔴 UMA BARRA DO PACIENTE POR TELA
//
// A auditoria de 03/12/2026 (Valentrax × Tasy) achou o Paciente 360 com a
// identificação num cartão grande, a alergia numa caixa logo abaixo e —
// ao abrir o prontuário da internação — um SEGUNDO cabeçalho com a alergia
// de novo. Agora é uma barra só, fixa, nas duas abas; o prontuário manda
// para ela o que só ele sabe (CID, dias, NEWS, reconciliação).
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { render, cleanup, screen, waitFor, fireEvent } from "@testing-library/react";
import Paciente360 from "./Paciente360.jsx";

afterEach(cleanup);

const USER = { name: "adauam", username: "adauam" };
const CAD = { prontuario: "T9035", nome_completo: "Maria Paula Rocha", data_nascimento: "1996-01-10", sexo: "F" };
const LEITO = { id: 1, identificacao: "T-35", setor: "UTI", prontuario: "T9035", status: "ocupado", data_internacao: "2026-12-01" };
const EPISODIO = { id: 42, prontuario: "T9035", status: "aberto", admissao_em: "2026-12-01T10:00:00Z", leito: "T-35", setor: "UTI", cid_principal: "J18", motivo_internacao: "Pneumonia" };

function banco({ leito = null, episodio = null, alergias = [] } = {}) {
  return async url => {
    const tabela = String(url).split("?")[0];
    if (tabela === "pacientes") return [CAD];
    if (tabela === "leitos") return leito ? [leito] : [];
    if (tabela === "pep_episodios") return episodio ? [episodio] : [];
    if (tabela === "pep_alergias") return alergias;
    return [];
  };
}

async function abrir(opcoes) {
  render(<Paciente360 sb={banco(opcoes)} currentUser={USER} canEdit={true} />);
  fireEvent.change(screen.getByPlaceholderText(/Prontuário, nome, CPF/i), { target: { value: "T9035" } });
  fireEvent.click(screen.getByText("Buscar"));
  await waitFor(() => expect(screen.getAllByRole("region", { name: "Identificação do paciente" }).length).toBe(1));
}
const barras = () => screen.getAllByRole("region", { name: "Identificação do paciente" });

describe("🔴 a barra do Paciente 360", () => {
  it("identifica pela regra do cadastro e mostra a alergia nela", async () => {
    await abrir();
    const [b] = barras();
    expect(b.textContent).toContain("M.P.R.");
    expect(b.textContent).toContain("prontuário T9035");
    // Ninguém perguntou: âmbar e dito com todas as letras, nunca "sem alergia".
    expect(b.textContent).toContain("Alergias não avaliadas");
  });

  it("o cartão de alergias antigo não existe mais — a alergia não aparece duas vezes", async () => {
    await abrir();
    expect(screen.queryByText(/Alergias não avaliadas — pergunte/)).toBeNull();
    expect(screen.getAllByText(/Alergias não avaliadas/)).toHaveLength(1);
    // …mas o caminho para registrar continua logo abaixo.
    expect(screen.getByText("+ Registrar alergia")).toBeTruthy();
  });

  it("⚠️ com alergia registrada não oferece \"nega alergias\" — seria um registro contra os outros", async () => {
    await abrir({ alergias: [{ id: 1, prontuario: "T9035", tipo: "medicamento", agente: "Dipirona", gravidade: "moderada", situacao: "ativa" }] });
    expect(barras()[0].textContent).toContain("Alergia: Dipirona");
    expect(screen.getByText("+ Registrar alergia")).toBeTruthy();
    expect(screen.queryByText("Paciente nega alergias")).toBeNull();
  });

  it("sem registro, os dois caminhos estão lá", async () => {
    await abrir();
    expect(screen.getByText("Paciente nega alergias")).toBeTruthy();
  });

  it("internado: a barra diz onde está", async () => {
    await abrir({ leito: LEITO });
    expect(barras()[0].textContent).toContain("Internado — leito T-35 · UTI");
  });

  it("🔴 com o prontuário da internação aberto continua UMA barra, e o CID do episódio sobe para ela", async () => {
    await abrir({ leito: LEITO, episodio: EPISODIO });
    fireEvent.click(screen.getByText("Prontuário da internação"));
    await waitFor(() => expect(barras()[0].textContent).toContain("CID J18"));
    expect(barras()).toHaveLength(1);
    expect(barras()[0].textContent).toContain("Pneumonia");
  });

  it("🔴 voltar ao resumo tira da barra o que era do prontuário", async () => {
    await abrir({ leito: LEITO, episodio: EPISODIO });
    fireEvent.click(screen.getByText("Prontuário da internação"));
    await waitFor(() => expect(barras()[0].textContent).toContain("CID J18"));
    fireEvent.click(screen.getAllByText("Resumo do paciente").find(el => el.tagName === "BUTTON" && !el.style.background.includes("gradient")));
    await waitFor(() => expect(barras()[0].textContent).not.toContain("CID J18"));
    expect(barras()).toHaveLength(1);
  });
});
