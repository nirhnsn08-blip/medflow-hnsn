import { describe, it, expect } from "vitest";
import { itemCopiado, copiarAnterior, rascunhoDesatualizado } from "./prescricao-rascunho.js";

const ONTEM = {
  id: 77, prescricao_id: 9, ordem: 3, usuario: "Dr. Ontem", criado_em: "2026-12-05T10:00:00Z", estado: "ativo",
  tipo: "medicamento", medicamento_id: 12, descricao: "Dipirona 500 mg", dose: "500 mg", dose_valor: 500,
  dose_unidade: "mg", via: "EV", frequencia: "6/6h (4x)", frequencia_dia: 4, se_necessario: false, duracao_dias: 5,
};

describe("copiar um item da prescrição anterior", () => {
  it("leva o que foi prescrito e deixa para trás o que era da prescrição de ontem", () => {
    const c = itemCopiado(ONTEM);
    expect(c).toMatchObject({ descricao: "Dipirona 500 mg", dose_valor: 500, via: "EV", duracao_dias: 5, copiado: true });
    // 🔴 `prescricao_id` copiado faria o item novo apontar para a prescrição antiga.
    for (const fora of ["id", "prescricao_id", "ordem", "usuario", "criado_em", "estado"]) expect(c).not.toHaveProperty(fora);
  });

  it("toda chave copiada veio do item (ou é a marca de cópia) — nada inventado", () => {
    for (const k of Object.keys(itemCopiado(ONTEM))) expect([...Object.keys(ONTEM), "copiado"]).toContain(k);
  });

  it("coluna clínica que a tela ainda não preenche também é copiada", () => {
    // Quando a diluição ganhar campo, ela não pode sumir da prescrição de amanhã.
    expect(itemCopiado({ ...ONTEM, diluicao: "em 100 mL SF 0,9%" }).diluicao).toBe("em 100 mL SF 0,9%");
  });
});

describe("copiar a prescrição anterior para o rascunho", () => {
  it("acrescenta os itens, marcados como cópia", () => {
    const r = copiarAnterior([], [ONTEM, { ...ONTEM, id: 78, medicamento_id: 13, descricao: "Omeprazol" }]);
    expect(r.copiados).toBe(2);
    expect(r.itens.every(i => i.copiado)).toBe(true);
  });

  it("⚠️ clicar duas vezes não dobra a dipirona", () => {
    const uma = copiarAnterior([], [ONTEM]);
    const duas = copiarAnterior(uma.itens, [ONTEM]);
    expect(duas.itens).toHaveLength(1);
    expect(duas.repetidos).toBe(1);
  });

  it("o que o médico já escreveu fica, e na frente", () => {
    const meu = { tipo: "medicamento", medicamento_id: 50, descricao: "Ceftriaxona", dose: "1 g", via: "EV", frequencia: "12/12h (2x)" };
    const r = copiarAnterior([meu], [ONTEM]);
    expect(r.itens[0]).toBe(meu);
    expect(r.itens).toHaveLength(2);
  });

  it("mesma droga com OUTRA dose é outro item — o médico decide", () => {
    const r = copiarAnterior([{ ...itemCopiado(ONTEM), dose: "1 g", dose_valor: 1000 }], [ONTEM]);
    expect(r.itens).toHaveLength(2);
  });

  it("item sem medicamento do catálogo compara pela descrição", () => {
    const cuidado = { tipo: "cuidado", descricao: "Mudança de decúbito 2/2h", via: "", frequencia: "" };
    expect(copiarAnterior([{ ...cuidado, descricao: "  mudança de decúbito 2/2h " }], [cuidado]).itens).toHaveLength(1);
  });

  it("nada para copiar não quebra", () => {
    expect(copiarAnterior(null, null)).toEqual({ itens: [], copiados: 0, repetidos: 0 });
  });
});

describe("🔴 o rascunho ficou para trás?", () => {
  const P1 = { id: 1, assinada_em: "2026-12-05T08:00:00Z" };
  const P2 = { id: 2, assinada_em: "2026-12-06T09:00:00Z", substitui_id: 1 };

  it("em dia: a vigente é a mesma em que ele nasceu", () => {
    expect(rascunhoDesatualizado({ base_prescricao_id: 1 }, [P1]).desatualizado).toBe(false);
  });

  it("outro profissional liberou uma prescrição no meio", () => {
    const r = rascunhoDesatualizado({ base_prescricao_id: 1 }, [P1, P2]);
    expect(r.desatualizado).toBe(true);
    expect(r.vigente.id).toBe(2);
  });

  it("nasceu sem prescrição nenhuma, e agora há uma", () => {
    expect(rascunhoDesatualizado({ base_prescricao_id: null }, [P1]).desatualizado).toBe(true);
  });

  it("nasceu sem prescrição e continua sem", () => {
    expect(rascunhoDesatualizado({ base_prescricao_id: null }, []).desatualizado).toBe(false);
  });

  it("o id que vem do banco como texto não vira falso alarme", () => {
    expect(rascunhoDesatualizado({ base_prescricao_id: "1" }, [P1]).desatualizado).toBe(false);
  });
});
