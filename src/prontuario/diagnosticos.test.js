import { describe, it, expect } from "vitest";
import {
  normalizarCid, cidValido, formatarCid, condicoesVigentes, listaDeProblemas, acoesDe,
  validarCondicao, dadosDaCondicao, dadosDaMudanca, formularioDe, detalheDe, FORMULARIO_VAZIO,
} from "./diagnosticos.js";
import { FALHA } from "../util/leitura.js";

const HOJE = "2026-12-07";
const PNEUMONIA = { id: 1, prontuario: "T1", categoria: "diagnostico", certeza: "hipotese", cid: "J189",
  descricao: "Pneumonia", situacao: "ativa", episodio_id: 7, criado_em: "2026-12-05T10:00:00Z" };
const HAS = { id: 2, prontuario: "T1", categoria: "comorbidade", cid: "I10", descricao: "Hipertensão",
  situacao: "ativa", criado_em: "2026-01-01T10:00:00Z" };

describe("CID", () => {
  it("normaliza como o faturamento grava", () => {
    expect(normalizarCid(" j18.9 ")).toBe("J189");
    expect(normalizarCid("")).toBeNull();
  });
  it("valida pela mesma regra do banco", () => {
    expect(["J18", "J189", "A090"].every(cidValido)).toBe(true);
    expect(["J18.9", "J1", "PNEUMONIA", "J1899", ""].some(cidValido)).toBe(false);
  });
  it("formata para ler", () => {
    expect(formatarCid("J189")).toBe("J18.9");
    expect(formatarCid("I10")).toBe("I10");
    expect(formatarCid(null)).toBe("");
  });
});

describe("a lista que vale", () => {
  it("🔴 a correção substitui o corrigido — sem apagar nada", () => {
    const confirmada = { ...PNEUMONIA, id: 3, certeza: "confirmado", corrige_id: 1, criado_em: "2026-12-06T10:00:00Z" };
    const v = condicoesVigentes([PNEUMONIA, HAS, confirmada]);
    expect(v.map(r => r.id).sort()).toEqual([2, 3]);
  });

  it("agrupa os ativos na ordem: diagnósticos, depois comorbidades", () => {
    const l = listaDeProblemas([HAS, PNEUMONIA], { episodioId: 7 });
    expect(l.ativos.map(g => g.chave)).toEqual(["diagnostico", "comorbidade"]);
    expect(l.total).toBe(2);
    expect(l.ativos[0].itens[0]).toMatchObject({ cidTexto: "J18.9", nestaInternacao: true });
    expect(l.ativos[1].itens[0].nestaInternacao).toBe(false);
    // comorbidade anotada nesta internação não é "desta internação"
    const dm = listaDeProblemas([{ ...HAS, episodio_id: 7 }], { episodioId: 7 });
    expect(dm.ativos[0].itens[0].nestaInternacao).toBe(false);
  });

  it("resolvido e descartado saem dos ativos e vão para os encerrados", () => {
    const resolvida = { ...HAS, id: 4, situacao: "resolvida", corrige_id: 2, fim: "2026-12-07" };
    const l = listaDeProblemas([PNEUMONIA, HAS, resolvida]);
    expect(l.total).toBe(1);
    expect(l.encerrados.map(r => r.id)).toEqual([4]);
  });

  it("categoria que a tela não conhece não some: vai para 'Outros registros'", () => {
    const l = listaDeProblemas([{ id: 9, categoria: "cronica", descricao: "HAS antiga", situacao: "ativa" }]);
    expect(l.ativos).toEqual([expect.objectContaining({ chave: "_outras", rotulo: "Outros registros" })]);
  });

  it("🔴 leitura que falhou não vira 'nenhum diagnóstico'", () => {
    expect(listaDeProblemas(FALHA)).toMatchObject({ falhou: true, total: 0 });
    expect(listaDeProblemas([]).falhou).toBe(false);
  });
});

describe("o que se pode fazer", () => {
  it("hipótese: confirmar, descartar ou corrigir — não 'resolver'", () => {
    expect(acoesDe(PNEUMONIA)).toEqual(["confirmar", "descartar", "corrigir"]);
  });
  it("confirmado e comorbidade: resolver ou corrigir", () => {
    expect(acoesDe({ ...PNEUMONIA, certeza: "confirmado" })).toEqual(["resolver", "corrigir"]);
    expect(acoesDe(HAS)).toEqual(["resolver", "corrigir"]);
  });
  it("encerrado e categoria de outro fluxo: nada", () => {
    expect(acoesDe({ ...HAS, situacao: "resolvida" })).toEqual([]);
    expect(acoesDe({ ...HAS, categoria: "dispositivo" })).toEqual([]);
  });
});

describe("registrar", () => {
  const F = o => ({ ...FORMULARIO_VAZIO, ...o });

  it("🔴 diagnóstico exige dizer se é hipótese ou confirmado — não há padrão", () => {
    expect(FORMULARIO_VAZIO.certeza).toBe("");
    expect(validarCondicao(F({ descricao: "Pneumonia" }), { hoje: HOJE }).erros.join(" ")).toMatch(/hipótese ou diagnóstico confirmado/);
    expect(validarCondicao(F({ descricao: "Pneumonia", certeza: "hipotese" }), { hoje: HOJE }).erros).toEqual([]);
  });

  it("comorbidade não pede certeza", () => {
    expect(validarCondicao(F({ categoria: "comorbidade", descricao: "Diabetes" }), { hoje: HOJE }).erros).toEqual([]);
  });

  it("recusa CID que não é CID-10, descrição curta e início no futuro", () => {
    const { erros } = validarCondicao(F({ cid: "PNEUMO", descricao: "x", certeza: "hipotese", inicio: "2027-01-01" }), { hoje: HOJE });
    expect(erros.join(" ")).toMatch(/não é um CID-10/);
    expect(erros.join(" ")).toMatch(/Descreva/);
    expect(erros.join(" ")).toMatch(/futuro/);
  });

  it("avisa (sem bloquear) o que já está na lista, por CID ou por descrição", () => {
    const porCid = validarCondicao(F({ cid: "j18.9", descricao: "Pneumonia lobar", certeza: "confirmado" }), { hoje: HOJE, ativos: [PNEUMONIA] });
    expect(porCid.erros).toEqual([]);
    expect(porCid.avisos.join(" ")).toMatch(/Já está na lista: J18.9 — Pneumonia/);
    const porTexto = validarCondicao(F({ categoria: "comorbidade", descricao: "hipertensão" }), { hoje: HOJE, ativos: [HAS] });
    expect(porTexto.avisos).toHaveLength(1);
  });

  it("a linha gravada: CID normalizado, vazio vira null, certeza só no diagnóstico", () => {
    expect(dadosDaCondicao(F({ cid: "j18.9", descricao: " Pneumonia ", certeza: "hipotese" }), { episodioId: 7 }))
      .toEqual({ categoria: "diagnostico", descricao: "Pneumonia", cid: "J189", certeza: "hipotese", situacao: "ativa",
        inicio: null, gravidade: null, observacao: null, episodio_id: 7 });
    expect(dadosDaCondicao(F({ categoria: "comorbidade", descricao: "DM2", certeza: "hipotese" })).certeza).toBeNull();
  });
});

describe("🔴 mudar é gravar uma linha nova que aponta para a anterior", () => {
  it("confirmar: certeza muda, o resto é copiado — inclusive a internação de origem", () => {
    const { dados } = dadosDaMudanca(PNEUMONIA, "confirmar", { hoje: HOJE });
    expect(dados).toMatchObject({ corrige_id: 1, certeza: "confirmado", situacao: "ativa", cid: "J189",
      descricao: "Pneumonia", episodio_id: 7, motivo_correcao: "Diagnóstico confirmado" });
    expect(dados).not.toHaveProperty("id");
  });

  it("descartar e resolver levam a data de fim", () => {
    expect(dadosDaMudanca(PNEUMONIA, "descartar", { hoje: HOJE, motivo: "RX normal" }).dados)
      .toMatchObject({ situacao: "descartada", fim: HOJE, motivo_correcao: "RX normal" });
    expect(dadosDaMudanca(HAS, "resolver", { hoje: HOJE }).dados).toMatchObject({ situacao: "resolvida", fim: HOJE });
  });

  it("corrigir exige o motivo e valida o formulário de novo", () => {
    expect(dadosDaMudanca(PNEUMONIA, "corrigir", { formulario: formularioDe(PNEUMONIA), hoje: HOJE }).erro).toMatch(/o que estava errado/);
    expect(dadosDaMudanca(PNEUMONIA, "corrigir", { motivo: "CID errado", formulario: { ...formularioDe(PNEUMONIA), cid: "XX" }, hoje: HOJE }).erro)
      .toMatch(/não é um CID-10/);
    const { dados } = dadosDaMudanca(PNEUMONIA, "corrigir", { motivo: "CID errado", formulario: { ...formularioDe(PNEUMONIA), cid: "J15.9" }, hoje: HOJE });
    expect(dados).toMatchObject({ corrige_id: 1, cid: "J159", motivo_correcao: "CID errado", episodio_id: 7 });
  });

  it("corrigir não se acusa de repetido contra ele mesmo", () => {
    const { dados } = dadosDaMudanca(PNEUMONIA, "corrigir", { motivo: "grafia", formulario: { ...formularioDe(PNEUMONIA), descricao: "Pneumonia lobar" }, hoje: HOJE, ativos: [PNEUMONIA] });
    expect(dados).not.toBeNull();
  });

  it("ação que não vale para o registro é recusada", () => {
    expect(dadosDaMudanca(PNEUMONIA, "resolver", { hoje: HOJE }).erro).toMatch(/não vale/);
    expect(dadosDaMudanca({ ...HAS, situacao: "resolvida" }, "resolver", { hoje: HOJE }).erro).toMatch(/não vale/);
  });
});

describe("a linha de detalhe", () => {
  it("só o que existe", () => {
    expect(detalheDe({ ...PNEUMONIA, gravidade: "moderada", inicio: "2026-12-03" })).toBe("moderada · desde 2026-12-03");
    expect(detalheDe({ ...PNEUMONIA, certeza: "confirmado" })).toBe("Confirmado");
    expect(detalheDe({ ...HAS, situacao: "resolvida", fim: "2026-12-07" })).toBe("Resolvido · em 2026-12-07");
    expect(detalheDe({})).toBe("");
  });

  it("🔴 a correção deixa vestígio: o motivo escrito aparece; o texto padrão, não", () => {
    expect(detalheDe({ ...HAS, corrige_id: 2, motivo_correcao: "Faltou a subcategoria do CID" })).toBe("última mudança: Faltou a subcategoria do CID");
    expect(detalheDe({ ...PNEUMONIA, certeza: "confirmado", corrige_id: 1, motivo_correcao: "Diagnóstico confirmado" })).toBe("Confirmado");
  });
});
