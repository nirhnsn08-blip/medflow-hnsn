import { describe, it, expect } from "vitest";
import { gruposDoProntuario, linhaDoLocal, textoDaAlergia } from "./layout-lateral.js";

describe("os itens do prontuário", () => {
  const todos = g => g.flatMap(x => x.itens);

  it("todo item da lista abre uma tela que existe", () => {
    const chaves = todos(gruposDoProntuario()).map(i => i.chave);
    expect(chaves.sort()).toEqual(["adep", "admissao", "alta", "diagnosticos", "escalas", "exames", "prescricao", "reconciliacao", "sae", "sinais", "timeline", "visao"]);
  });

  it("🔴 nenhum item 'planejado' na tela: produto vendido não promete o que não abre", () => {
    for (const g of gruposDoProntuario()) {
      expect(g.planejado).toBeUndefined();
      for (const i of g.itens) expect(Object.keys(i).sort()).toEqual(["chave", "contagem", "pendente", "rotulo"]);
    }
  });

  it("exames fica junto dos sinais vitais, onde o plantão procura resultado", () => {
    const grupo = gruposDoProntuario().find(g => g.itens.some(i => i.chave === "exames"));
    const ch = grupo.itens.map(i => i.chave);
    expect(ch.indexOf("exames")).toBe(ch.indexOf("sinais") + 1);
  });

  it("🔴 contagem desconhecida não vira zero", () => {
    const itens = todos(gruposDoProntuario({ contagens: { sinais: 0 } }));
    expect(itens.find(i => i.chave === "sinais").contagem).toBe(0);
    expect(itens.find(i => i.chave === "timeline").contagem).toBeNull();
    expect(itens.find(i => i.chave === "exames").contagem).toBeNull();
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
    expect(r.tom).toBe("alerta");
    expect(r.texto).toBe("Alergia: Dipirona (moderada), Penicilina");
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

describe("🔴 alergia que veio só do texto do atendimento", () => {
  it("sai marcada 'a confirmar' — a barra não apaga a diferença que a caixa antiga mostrava", () => {
    const r = textoDaAlergia({ estado: "com_alergia", itens: [
      { rotulo: "Dipirona", gravidade: "grave", fonte: "registro", quem: "Ana" },
      { rotulo: "Látex", fonte: "legado" },
    ] });
    expect(r.texto).toBe("Alergia: Dipirona (grave), Látex — a confirmar");
    expect(r.detalhe).toContain("registrado por Ana");
    expect(r.detalhe).toContain("não confirmado");
  });
});

describe("a linha do local na barra", () => {
  it("junta só o que existe", () => {
    expect(linhaDoLocal({ leito: "T-35", setor: "UTI", dias: 3, cid: "J18", motivo: "Pneumonia" }))
      .toBe("leito T-35 · UTI · 3 dia(s) de internação · CID J18 · Pneumonia");
    expect(linhaDoLocal({ leito: "T-35" })).toBe("leito T-35");
    expect(linhaDoLocal()).toBe("");
  });
  it("🔴 dia zero aparece; dia desconhecido não vira 'NaN dia(s)'", () => {
    expect(linhaDoLocal({ dias: 0 })).toBe("0 dia(s) de internação");
    expect(linhaDoLocal({ dias: null })).toBe("");
    expect(linhaDoLocal({ dias: NaN })).toBe("");
  });
});
