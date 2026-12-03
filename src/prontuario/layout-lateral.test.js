import { describe, it, expect } from "vitest";
import { lerLayout, gravarLayout, gruposDoProntuario, textoDaAlergia, LAYOUTS } from "./layout-lateral.js";

const memoria = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

describe("a preferência de layout", () => {
  it("o padrão continua sendo o de abas", () => {
    expect(lerLayout(memoria())).toBe(LAYOUTS.ABAS);
  });

  it("guarda e lê a escolha da pessoa", () => {
    const m = memoria();
    gravarLayout(LAYOUTS.LATERAL, m);
    expect(lerLayout(m)).toBe(LAYOUTS.LATERAL);
  });

  it("🔴 armazenamento bloqueado não derruba a tela — vale o padrão", () => {
    const quebrado = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("bloqueado"); } };
    expect(lerLayout(quebrado)).toBe(LAYOUTS.ABAS);
    expect(() => gravarLayout(LAYOUTS.LATERAL, quebrado)).not.toThrow();
    expect(lerLayout(undefined)).toBe(LAYOUTS.ABAS);
  });

  it("valor estranho guardado vira o padrão", () => {
    const m = memoria(); m.setItem("valentrax.prontuario.layout", "qualquer");
    expect(lerLayout(m)).toBe(LAYOUTS.ABAS);
  });
});

describe("os itens do prontuário", () => {
  const todos = g => g.flatMap(x => x.itens);

  it("todo item que existe hoje no layout de abas está na lista", () => {
    const chaves = todos(gruposDoProntuario()).filter(i => !i.planejado).map(i => i.chave);
    expect(chaves.sort()).toEqual(["admissao", "alta", "escalas", "prescricao", "reconciliacao", "sae", "sinais", "timeline", "visao"]);
  });

  it("🔴 os planejados aparecem desabilitados, com o motivo", () => {
    const planejados = todos(gruposDoProntuario()).filter(i => i.planejado);
    expect(planejados.map(i => i.chave)).toEqual(["exames", "diagnosticos", "dispositivos", "balanco"]);
    for (const p of planejados) expect(p.nota).toBeTruthy();
  });

  it("🔴 contagem desconhecida não vira zero", () => {
    const itens = todos(gruposDoProntuario({ contagens: { sinais: 0 } }));
    expect(itens.find(i => i.chave === "sinais").contagem).toBe(0);
    expect(itens.find(i => i.chave === "timeline").contagem).toBeNull();
  });

  it("pendência aparece só quando há", () => {
    const itens = todos(gruposDoProntuario({ pendencias: { reconciliacao: 2, alta: 0 } }));
    expect(itens.find(i => i.chave === "reconciliacao").pendente).toBe(2);
    expect(itens.find(i => i.chave === "alta").pendente).toBe(0);
  });
});

describe("a alergia na barra do paciente", () => {
  it("lista cada alergia com a gravidade", () => {
    const r = textoDaAlergia({ estado: "com_alergia", itens: [{ rotulo: "Dipirona", gravidade: "moderada" }, { rotulo: "Penicilina" }] });
    expect(r).toEqual({ tom: "alerta", texto: "Alergia: Dipirona (moderada), Penicilina" });
  });

  it("negar alergia é um estado próprio", () => {
    expect(textoDaAlergia({ estado: "nenhuma", itens: [] }).texto).toBe("Nega alergias");
  });

  it("🔴 sem registro não é 'não tem'", () => {
    const r = textoDaAlergia({ estado: "sem_registro", itens: [] });
    expect(r.tom).toBe("atencao");
    expect(r.texto).toMatch(/não avaliadas/);
    expect(textoDaAlergia(undefined).texto).toMatch(/não avaliadas/);
  });
});
