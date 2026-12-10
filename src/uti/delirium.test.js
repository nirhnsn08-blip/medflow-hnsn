import { describe, it, expect } from "vitest";
import { avaliarCamIcu, aspecto3DoRass, pendentesDeCamIcu, ASPECTOS, RASS_NAO_AVALIAVEL } from "./delirium.js";

describe("aspecto3DoRass", () => {
  it("RASS zero é consciência NÃO alterada", () => {
    expect(aspecto3DoRass(0)).toBe(false);
  });
  it("qualquer RASS diferente de zero é consciência alterada", () => {
    expect(aspecto3DoRass(-1)).toBe(true);
    expect(aspecto3DoRass(2)).toBe(true);
  });
  it("RASS não aferido não é zero", () => {
    // 🔴 `Number(null)` é 0, e 0 significaria "consciência normal".
    expect(aspecto3DoRass(null)).toBe(null);
    expect(aspecto3DoRass("")).toBe(null);
  });
});

describe("avaliarCamIcu — o algoritmo", () => {
  it("1 E 2 E 3 → positivo", () => {
    const r = avaliarCamIcu({ rass: -1, agudo: true, desatencao: true, pensamento: false });
    expect(r.resultado).toBe("positivo");
    expect(r.positivo).toBe(true);
  });

  it("1 E 2 E 4 (com RASS zero) → positivo", () => {
    const r = avaliarCamIcu({ rass: 0, agudo: true, desatencao: true, pensamento: true });
    expect(r.resultado).toBe("positivo");
  });

  it("1 e 2 presentes, mas nem 3 nem 4 → negativo", () => {
    const r = avaliarCamIcu({ rass: 0, agudo: true, desatencao: true, pensamento: false });
    expect(r.resultado).toBe("negativo");
    expect(r.positivo).toBe(false);
  });

  it("sem desatenção → negativo, sem precisar de 3 nem 4", () => {
    const r = avaliarCamIcu({ rass: -2, agudo: true, desatencao: false });
    expect(r.resultado).toBe("negativo");
    expect(r.porQue).toMatch(/desatenção/);
  });

  it("sem início agudo → negativo", () => {
    const r = avaliarCamIcu({ rass: -2, agudo: false, desatencao: true });
    expect(r.resultado).toBe("negativo");
  });
});

describe("🔴 avaliarCamIcu — sedação profunda NÃO é rastreio negativo", () => {
  it("RASS −4 devolve NÃO AVALIÁVEL, não negativo", () => {
    // O erro que o arquivo existe para impedir: registrar "sem delirium"
    // em paciente que não responde a estímulo verbal.
    const r = avaliarCamIcu({ rass: -4, agudo: true, desatencao: true });
    expect(r.resultado).toBe("nao_avaliavel");
    expect(r.positivo).toBe(null);
    expect(r.avaliavel).toBe(false);
    expect(r.porQue).toMatch(/não responde/);
  });

  it("RASS −5 também", () => {
    expect(avaliarCamIcu({ rass: -5, agudo: true, desatencao: true }).resultado).toBe("nao_avaliavel");
  });

  it("RASS −3 ainda é avaliável — o corte é −4", () => {
    expect(RASS_NAO_AVALIAVEL).toBe(-4);
    expect(avaliarCamIcu({ rass: -3, agudo: true, desatencao: true, pensamento: false }).avaliavel).toBe(true);
  });

  it("não avaliável ignora o que já foi respondido, em vez de concluir com ele", () => {
    const r = avaliarCamIcu({ rass: -5, agudo: true, desatencao: true, pensamento: true });
    expect(r.resultado).toBe("nao_avaliavel");
    expect(r.aspectos.desatencao).toBe(null);
  });

  it("`positivo` nunca é `false` por falta de dado — quem checar `!positivo` erra", () => {
    for (const caso of [
      { rass: -5, agudo: true, desatencao: true },        // não avaliável
      { rass: -1, agudo: true },                           // incompleto
      {},                                                   // vazio
    ]) {
      expect(avaliarCamIcu(caso).positivo).toBe(null);
    }
  });
});

describe("avaliarCamIcu — incompleto é um resultado, não um negativo", () => {
  it("falta o aspecto 1", () => {
    expect(avaliarCamIcu({ rass: -1, desatencao: true }).resultado).toBe("incompleto");
  });
  it("falta o aspecto 2", () => {
    expect(avaliarCamIcu({ rass: -1, agudo: true }).resultado).toBe("incompleto");
  });
  it("1 e 2 presentes, RASS zero e aspecto 4 não respondido", () => {
    const r = avaliarCamIcu({ rass: 0, agudo: true, desatencao: true });
    expect(r.resultado).toBe("incompleto");
    expect(r.porQue).toMatch(/aspecto 4/);
  });
  it("1 e 2 presentes, sem RASS e sem aspecto 4", () => {
    expect(avaliarCamIcu({ agudo: true, desatencao: true }).resultado).toBe("incompleto");
  });
  it("texto no lugar de booleano não conta como sim", () => {
    // Campo que chega como "sim" da rede não vira `true` silenciosamente.
    expect(avaliarCamIcu({ rass: -1, agudo: "sim", desatencao: "sim" }).resultado).toBe("incompleto");
  });
  it("chamada sem nada não explode", () => {
    expect(avaliarCamIcu().resultado).toBe("incompleto");
    expect(avaliarCamIcu(undefined).resultado).toBe("incompleto");
  });
});

describe("ASPECTOS — o catálogo que a tela renderiza", () => {
  it("são quatro, na ordem do algoritmo", () => {
    expect(ASPECTOS.map(a => a.chave)).toEqual(["agudo", "desatencao", "consciencia", "pensamento"]);
  });
  it("o aspecto 3 é marcado como derivado do RASS — a tela não pede de novo", () => {
    expect(ASPECTOS[2].derivadoDoRass).toBe(true);
  });
  it("cada aspecto ensina COMO aferir, para quem está à beira do leito", () => {
    for (const a of ASPECTOS) expect(a.comoAferir.length).toBeGreaterThan(20);
  });
});

describe("pendentesDeCamIcu", () => {
  const agora = new Date("2026-12-09T12:00:00-03:00").getTime();
  const h = n => new Date(agora - n * 3600 * 1000).toISOString();

  it("quem nunca foi rastreado entra na lista", () => {
    const p = pendentesDeCamIcu([{ leito: "UTI-01", prontuario: "111" }], {}, agora);
    expect(p).toHaveLength(1);
    expect(p[0].motivo).toBe("nunca rastreado");
  });

  it("🔴 quem estava NÃO AVALIÁVEL continua pendente para sempre", () => {
    // É o paciente em que o delirium passa batido. Tirá-lo da lista é
    // como o indicador fica bonito e o paciente fica sem rastreio.
    const p = pendentesDeCamIcu(
      [{ leito: "UTI-02", prontuario: "222" }],
      { 222: { resultado: "nao_avaliavel", aferido_em: h(1) } },
      agora,
    );
    expect(p).toHaveLength(1);
    expect(p[0].motivo).toMatch(/não avaliável/);
  });

  it("rastreio negativo recente não é pendência", () => {
    const p = pendentesDeCamIcu(
      [{ leito: "UTI-03", prontuario: "333" }],
      { 333: { resultado: "negativo", aferido_em: h(2) } },
      agora,
    );
    expect(p).toHaveLength(0);
  });

  it("rastreio negativo vencido volta a ser pendência", () => {
    const p = pendentesDeCamIcu(
      [{ leito: "UTI-04", prontuario: "444" }],
      { 444: { resultado: "negativo", aferido_em: h(13) } },
      agora, 12,
    );
    expect(p[0].motivo).toMatch(/mais de 12 h/);
  });

  it("incompleto é pendência", () => {
    const p = pendentesDeCamIcu(
      [{ leito: "UTI-05", prontuario: "555" }],
      { 555: { resultado: "incompleto", aferido_em: h(1) } },
      agora,
    );
    expect(p[0].motivo).toMatch(/incompleto/);
  });

  it("leito vazio não gera pendência", () => {
    expect(pendentesDeCamIcu([{ leito: "UTI-06", prontuario: null }], {}, agora)).toEqual([]);
  });
});
