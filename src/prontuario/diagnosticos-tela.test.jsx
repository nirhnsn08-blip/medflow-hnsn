// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════
// A TELA DE DIAGNÓSTICOS
//
// As regras estão provadas em diagnosticos.test.js; o banco, em
// supabase/condicoes-diagnostico.test.js. Aqui: o que a tela GRAVA quando o
// médico registra e confirma, e o que ela NÃO diz quando não leu.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { render, cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import Diagnosticos from "./Diagnosticos.jsx";
import { FALHA } from "../util/leitura.js";

afterEach(cleanup);

const MEDICO = { name: "Dra. Ana", nome: "Ana Souza", categoria: "medico", conselho: "CRM", registro_conselho: "12345" };
const EP = { id: 7, prontuario: "T1", cid_principal: "J189", motivo_internacao: "Pneumonia" };
const HIPOTESE = { id: 1, prontuario: "T1", categoria: "diagnostico", certeza: "hipotese", cid: "N390",
  descricao: "Infecção urinária", situacao: "ativa", episodio_id: 7, profissional_nome: "Dr. Beto", criado_em: "2026-12-05T10:00:00Z" };

function abrir({ condicoes = [], canEdit = true, devolve = d => [{ id: 99, ...d }] } = {}) {
  const gravados = [];
  let recarregou = 0;
  const sb = async (recurso, op = {}) => {
    const corpo = op.body ? JSON.parse(op.body) : null;
    if (op.method === "POST") gravados.push({ recurso, corpo });
    return devolve(corpo);
  };
  render(<Diagnosticos condicoes={condicoes} ep={EP} canEdit={canEdit} sb={sb} user={MEDICO} onOk={() => { recarregou++; }} />);
  return { gravados, recarregou: () => recarregou };
}
const mudar = (rotulo, valor) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });

describe("o topo e a lista", () => {
  it("mostra o CID de entrada da internação, formatado", () => {
    abrir();
    expect(screen.getByText("J18.9")).toBeTruthy();
    expect(screen.getByText("Nenhum diagnóstico ou comorbidade registrado para este paciente.")).toBeTruthy();
  });

  it("hipótese aparece marcada, com quem registrou", () => {
    abrir({ condicoes: [HIPOTESE] });
    expect(screen.getByText("HIPÓTESE")).toBeTruthy();
    expect(screen.getByText("nesta internação")).toBeTruthy();
    expect(document.body.textContent).toMatch(/registrado por Dr\. Beto/);
  });

  it("🔴 lista que não deu para ler: avisa, e não oferece registrar nem diz 'nenhum'", () => {
    abrir({ condicoes: FALHA });
    expect(screen.getByRole("alert").textContent).toMatch(/Não foi possível ler a lista de problemas/);
    expect(screen.queryByText(/Nenhum diagnóstico/)).toBeNull();
    expect(screen.queryByText("+ Registrar diagnóstico ou comorbidade")).toBeNull();
  });

  it("sem permissão de editar: lê, mas não tem botão", () => {
    abrir({ condicoes: [HIPOTESE], canEdit: false });
    expect(screen.queryByText("+ Registrar diagnóstico ou comorbidade")).toBeNull();
    expect(screen.queryByText("Confirmar")).toBeNull();
  });
});

describe("registrar", () => {
  it("🔴 grava o diagnóstico com CID normalizado, certeza, internação e assinatura", async () => {
    const { gravados } = abrir();
    fireEvent.click(screen.getByText("+ Registrar diagnóstico ou comorbidade"));
    mudar("CID-10", "j18.9");
    mudar("Descrição", "Pneumonia adquirida na comunidade");
    mudar("Hipótese ou confirmado?", "confirmado");
    fireEvent.click(screen.getByText("Registrar"));
    await waitFor(() => expect(gravados).toHaveLength(1));
    expect(gravados[0].recurso).toBe("pep_condicoes");
    expect(gravados[0].corpo).toMatchObject({ prontuario: "T1", categoria: "diagnostico", cid: "J189", certeza: "confirmado",
      situacao: "ativa", episodio_id: 7, registro_conselho: "12345" });
    expect(gravados[0].corpo).not.toHaveProperty("corrige_id");
  });

  it("sem dizer hipótese ou confirmado, não grava", () => {
    const { gravados } = abrir();
    fireEvent.click(screen.getByText("+ Registrar diagnóstico ou comorbidade"));
    mudar("Descrição", "Pneumonia");
    fireEvent.click(screen.getByText("Registrar"));
    expect(screen.getByRole("alert").textContent).toMatch(/hipótese ou diagnóstico confirmado/);
    expect(gravados).toHaveLength(0);
  });

  it("🔴 o banco não devolveu a linha: a tela diz que NÃO gravou", async () => {
    abrir({ devolve: () => null });
    fireEvent.click(screen.getByText("+ Registrar diagnóstico ou comorbidade"));
    mudar("Tipo", "comorbidade");
    mudar("Descrição", "Diabetes tipo 2");
    fireEvent.click(screen.getByText("Registrar"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Não foi gravado/));
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("mudar", () => {
  it("confirmar a hipótese grava uma linha nova apontando para ela", async () => {
    const { gravados, recarregou } = abrir({ condicoes: [HIPOTESE] });
    fireEvent.click(screen.getByLabelText("Confirmar N39.0 Infecção urinária"));
    fireEvent.click(screen.getByText("Gravar como confirmado"));
    await waitFor(() => expect(gravados).toHaveLength(1));
    expect(gravados[0].corpo).toMatchObject({ corrige_id: 1, certeza: "confirmado", cid: "N390", episodio_id: 7 });
    expect(recarregou()).toBe(1);
  });

  it("corrigir sem dizer o que estava errado não grava", async () => {
    const { gravados } = abrir({ condicoes: [HIPOTESE] });
    fireEvent.click(screen.getByLabelText("Corrigir N39.0 Infecção urinária"));
    mudar("CID-10", "N30.0");
    fireEvent.click(screen.getByText("Gravar correção"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/o que estava errado/));
    expect(gravados).toHaveLength(0);
  });
});
