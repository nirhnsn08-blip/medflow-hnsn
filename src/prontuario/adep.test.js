import { describe, it, expect } from "vitest";
import { inicioDoDiaDeEnfermagem, colunasDaGrade, gradeAdep, podeAdministrarDaGrade, administracaoDaDose } from "./adep.js";
import { FALHA } from "../util/leitura.js";

// Horário LOCAL, como a enfermaria vê.
const h = (dia, hora, min = 0) => new Date(2026, 11, dia, hora, min);
const INICIO = h(6, 7);

const CEFTRIAXONA = { id: 1, prescricao_id: 9, descricao: "Ceftriaxona 1 g", dose: "1 g", via: "EV", frequencia: "8/8h (3x)", frequencia_dia: 3 };
const DIPIRONA = { id: 2, prescricao_id: 9, descricao: "Dipirona 1 g", dose: "1 g", via: "EV", frequencia: "6/6h (4x)", frequencia_dia: 4 };
const SOS = { id: 3, prescricao_id: 9, descricao: "Ondansetrona 4 mg", se_necessario: true };

const apraz = (id, quando, item = 1) => ({ id, item_id: item, previsto_para: quando.toISOString() });
const APRAZ = [apraz(101, h(6, 8)), apraz(102, h(6, 16)), apraz(103, h(7, 0)), apraz(104, h(7, 8))];
const adm = (x) => ({ item_id: 1, status: "administrado", ...x, administrado_em: x.administrado_em.toISOString() });

const grade = (x) => gradeAdep({ itens: [CEFTRIAXONA], aprazamentos: APRAZ, administracoes: [], inicio: INICIO, agora: h(6, 7, 30), ...x });
const doses = g => g.linhas[0].doses;

describe("o dia de enfermagem", () => {
  it("começa às 07h; antes disso ainda é o dia que começou ontem", () => {
    expect(inicioDoDiaDeEnfermagem(h(6, 6, 59))).toEqual(h(5, 7));
    expect(inicioDoDiaDeEnfermagem(h(6, 7))).toEqual(h(6, 7));
    expect(inicioDoDiaDeEnfermagem(h(6, 23, 50))).toEqual(h(6, 7));
  });

  it("24 colunas, das 07h às 06h", () => {
    const c = colunasDaGrade(INICIO);
    expect(c).toHaveLength(24);
    expect(c[0].getHours()).toBe(7);
    expect(c[23].getHours()).toBe(6);
  });
});

describe("os horários da linha", () => {
  it("aprazado: as doses da janela, cada uma na sua coluna — e a das 08h de amanhã fica fora", () => {
    const g = grade();
    expect(g.linhas[0].origem).toBe("aprazado");
    expect(doses(g).map(d => d.coluna)).toEqual([1, 9, 17]);
  });

  it("🔴 aprazado sem dose nesta janela NÃO ganha horário inventado", () => {
    const g = grade({ aprazamentos: [apraz(201, h(8, 8))] });
    expect(g.linhas[0].origem).toBe("aprazado");
    expect(doses(g)).toEqual([]);
  });

  it("sem aprazamento: deriva da frequência e diz que é sugestão — atravessando a meia-noite", () => {
    const g = gradeAdep({ itens: [DIPIRONA], aprazamentos: [], administracoes: [], inicio: INICIO, agora: h(6, 7) });
    expect(g.linhas[0].origem).toBe("sugerido");
    expect(doses(g).map(d => d.horario.getHours())).toEqual([12, 18, 0, 6]);
  });

  it("aprazamento não lido: deriva, mas avisa que pode haver plano que a tela não viu", () => {
    const g = gradeAdep({ itens: [DIPIRONA], aprazamentos: FALHA, administracoes: [], inicio: INICIO, agora: h(6, 7) });
    expect(g.linhas[0].origem).toBe("indisponivel");
    expect(doses(g)).toHaveLength(4);
  });

  it("o horário derivado respeita o início da prescrição", () => {
    const g = gradeAdep({ itens: [DIPIRONA], aprazamentos: [], administracoes: [], inicio: INICIO, agora: h(6, 7), inicioPrescricao: h(6, 15) });
    expect(doses(g).map(d => d.horario.getHours())).toEqual([18, 0, 6]);
  });
});

describe("o estado de cada dose", () => {
  it("pendente antes da hora, atrasada depois da tolerância", () => {
    const g = grade({ agora: h(6, 17, 30) });
    expect(doses(g).map(d => d.estado)).toEqual(["atrasada", "atrasada", "pendente"]);
    expect(g.resumo).toEqual({ atrasadas: 2, pendentes: 1, administradas: 0 });
  });

  it("🔴 com elo (aprazamento_id), a administração cumpre AQUELA dose — sem adivinhar", () => {
    // Dada às 16h05, mas registrada como a dose das 08h: é a das 08h, com atraso.
    const g = grade({ agora: h(6, 17, 30), administracoes: [adm({ aprazamento_id: 101, administrado_em: h(6, 16, 5) })] });
    expect(doses(g).map(d => d.estado)).toEqual(["administrada_com_atraso", "atrasada", "pendente"]);
  });

  it("sem elo, casa pelo horário, como a aba Prescrição", () => {
    const g = grade({ agora: h(6, 9), administracoes: [adm({ administrado_em: h(6, 8, 10) })] });
    expect(doses(g)[0]).toMatchObject({ estado: "administrada" });
  });

  it("não administrada (recusa) aparece como tal, com o motivo", () => {
    const g = grade({ agora: h(6, 9), administracoes: [adm({ aprazamento_id: 101, status: "recusado", motivo: "paciente recusou", administrado_em: h(6, 8, 5) })] });
    expect(doses(g)[0]).toMatchObject({ estado: "nao_administrada", status: "recusado", motivo: "paciente recusou" });
  });

  it("checagem corrigida por outra não conta", () => {
    const errada = { ...adm({ aprazamento_id: 101, administrado_em: h(6, 8, 5) }), id: 7 };
    const correcao = { ...adm({ aprazamento_id: 101, status: "nao_administrado", motivo: "checado no paciente errado", administrado_em: h(6, 8, 30) }), id: 8, corrige_id: 7 };
    const g = grade({ agora: h(6, 9), administracoes: [errada, correcao] });
    expect(doses(g)[0].estado).toBe("nao_administrada");
  });

  it("administração de outro item não cumpre dose desta linha", () => {
    const g = grade({ agora: h(6, 9), administracoes: [adm({ item_id: 2, administrado_em: h(6, 8, 10) })] });
    expect(doses(g)[0].estado).toBe("pendente");
  });
});

describe("o que não cumpriu horário nenhum", () => {
  it("dose extra aparece na hora em que foi dada — não some", () => {
    const g = grade({ agora: h(6, 12), administracoes: [
      adm({ aprazamento_id: 101, administrado_em: h(6, 8) }),
      adm({ administrado_em: h(6, 11, 20) }),
    ] });
    expect(doses(g)[0].estado).toBe("administrada");
    expect(g.linhas[0].extras).toHaveLength(1);
    expect(g.linhas[0].extras[0].coluna).toBe(4);
  });

  it("SOS não tem horário; cada administração aparece na sua hora", () => {
    const g = gradeAdep({ itens: [SOS], aprazamentos: [], inicio: INICIO, agora: h(6, 20),
      administracoes: [{ item_id: 3, status: "administrado", administrado_em: h(6, 14, 40).toISOString() }] });
    expect(g.linhas[0].origem).toBe("sos");
    expect(g.linhas[0].doses).toEqual([]);
    expect(g.linhas[0].extras.map(e => e.coluna)).toEqual([7]);
  });

  it("administração fora da janela não entra (é de outro dia de enfermagem)", () => {
    const g = gradeAdep({ itens: [SOS], aprazamentos: [], inicio: INICIO, agora: h(6, 20),
      administracoes: [{ item_id: 3, status: "administrado", administrado_em: h(5, 22).toISOString() }] });
    expect(g.linhas[0].extras).toEqual([]);
  });
});

describe("🔴 administrações que não foram lidas", () => {
  it("nenhuma dose vira 'pendente' nem 'atrasada' — é desconhecido", () => {
    const g = grade({ agora: h(6, 17, 30), administracoes: FALHA });
    expect(g.admsIlegiveis).toBe(true);
    expect(doses(g).every(d => d.estado === "desconhecido")).toBe(true);
    expect(g.resumo).toEqual({ atrasadas: 0, pendentes: 0, administradas: 0 });
  });

  it("e a grade não deixa registrar administração em cima disso — seria dose em dobro", () => {
    const g = grade({ agora: h(6, 17, 30), administracoes: FALHA });
    expect(doses(g).some(d => podeAdministrarDaGrade(g, d))).toBe(false);
    const lida = grade({ agora: h(6, 17, 30) });
    expect(podeAdministrarDaGrade(lida, doses(lida)[0])).toBe(true);
  });
});

describe("registrar a partir da grade", () => {
  it("dose aprazada leva o elo e o horário previsto", () => {
    const g = grade();
    expect(administracaoDaDose(CEFTRIAXONA, doses(g)[0])).toMatchObject({
      item_id: 1, prescricao_id: 9, status: "administrado", aprazamento_id: 101, previsto_para: h(6, 8).toISOString(),
    });
  });

  it("⚠️ horário sugerido NÃO vira previsto_para — palpite não é plano", () => {
    const g = gradeAdep({ itens: [DIPIRONA], aprazamentos: [], administracoes: [], inicio: INICIO, agora: h(6, 7) });
    expect(administracaoDaDose(DIPIRONA, doses(g)[0])).toMatchObject({ aprazamento_id: null, previsto_para: null });
  });

  it("a coluna de agora", () => {
    expect(grade({ agora: h(6, 9, 15) }).colunaAgora).toBe(2);
    expect(grade({ agora: h(7, 9) }).colunaAgora).toBe(-1);
  });
});

describe("🔴 dose fora do horário para MAIS CEDO (achado caminhando no demo)", () => {
  it("dose das 16h registrada às 14h aparece adiantada — não 'no horário'", () => {
    const g = grade({ agora: h(6, 14, 5), administracoes: [adm({ aprazamento_id: 102, administrado_em: h(6, 14) })] });
    expect(doses(g)[1].estado).toBe("administrada_adiantada");
    expect(g.resumo.administradas).toBe(1);
  });

  it("40 min antes ainda é no horário", () => {
    const g = grade({ agora: h(6, 15, 25), administracoes: [adm({ aprazamento_id: 102, administrado_em: h(6, 15, 20) })] });
    expect(doses(g)[1].estado).toBe("administrada");
  });

  it("a dose de daqui a 10 h não é clicável; a de daqui a 3 h é", () => {
    const g = grade({ agora: h(6, 13) });
    const [, as16, as00] = doses(g);
    expect(podeAdministrarDaGrade(g, as16)).toBe(true);
    expect(podeAdministrarDaGrade(g, as00)).toBe(false);
  });
});

describe("item contínuo (soro, O₂)", () => {
  it("não ganha horário derivado — a linha diz CONTÍNUO", () => {
    const SORO = { id: 5, prescricao_id: 9, tipo: "solucao", descricao: "SF 0,9%", continuo: true, frequencia: "Contínuo" };
    const g = gradeAdep({ itens: [SORO], aprazamentos: [], administracoes: [], inicio: INICIO, agora: h(6, 9) });
    expect(g.linhas[0].origem).toBe("continuo");
    expect(g.linhas[0].doses).toEqual([]);
  });
});
