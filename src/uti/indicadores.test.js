import { describe, it, expect } from "vitest";
import {
  somarDias, diaDe, pacienteDias, dispositivoDias,
  indicadoresDoPeriodo, reinternacoes24h, diasSemRegistro,
} from "./indicadores.js";

// Uma admissão curta e explícita, para o teste ler como uma frase.
const adm = (prontuario, de, ate, extra = {}) => ({
  prontuario, iniciais: prontuario.slice(0, 2).toUpperCase(),
  admissao_em: `${de}T08:00:00-03:00`,
  alta_em: ate ? `${ate}T10:00:00-03:00` : null,
  ...extra,
});
const dia = (prontuario, d, disp = {}) => ({ prontuario, dia: d, vm: false, cvc: false, svd: false, ...disp });

describe("somarDias", () => {
  it("anda um dia para frente e para trás", () => {
    expect(somarDias("2026-12-01", 1)).toBe("2026-12-02");
    expect(somarDias("2026-12-01", -1)).toBe("2026-11-30");
  });
  it("vira o mês e o ano", () => {
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDias("2027-01-01", -1)).toBe("2026-12-31");
  });
  it("atravessa 29 de fevereiro de ano bissexto", () => {
    expect(somarDias("2028-02-28", 1)).toBe("2028-02-29");
    expect(somarDias("2028-02-29", 1)).toBe("2028-03-01");
  });
  it("não inventa dia a partir de nada", () => {
    expect(somarDias(null, 1)).toBe(null);
    expect(somarDias("qualquer coisa", 1)).toBe(null);
  });
});

describe("diaDe", () => {
  it("devolve o dia LOCAL de um carimbo, não o dia UTC", () => {
    // 🔴 O bug mais caro deste projeto. 22h de 8/12 em Manaus (UTC−4) é
    // 02h de 9/12 em UTC. `toISOString().slice(0,10)` diria 9 — e o
    // dispositivo-dia iria para o dia errado, bagunçando os dois.
    expect(diaDe("2026-12-08T22:00:00-04:00")).toBe("2026-12-08");
  });
  it("não mexe numa data pura, que já é dia civil", () => {
    // Passar "2026-12-08" por `new Date` daria meia-noite UTC, que no
    // Brasil é 21h do dia 7 — a data voltaria um dia sozinha.
    expect(diaDe("2026-12-08")).toBe("2026-12-08");
  });
  it("não chuta dia de valor vazio ou inválido", () => {
    expect(diaDe(null)).toBe(null);
    expect(diaDe("")).toBe(null);
    expect(diaDe("ontem")).toBe(null);
  });
});

describe("pacienteDias", () => {
  it("conta o dia da ADMISSÃO e não conta o dia da ALTA", () => {
    // Entrou dia 1, saiu dia 4: dias 1, 2 e 3 = 3 paciente-dias.
    // 🔴 Quem conta as duas pontas diria 4, e TODA densidade de
    // incidência sairia menor do que é.
    const { total } = pacienteDias([adm("111", "2026-12-01", "2026-12-04")], "2026-12-01", "2026-12-31");
    expect(total).toBe(3);
  });

  it("entrou e saiu no mesmo dia conta 1, não 0", () => {
    // O paciente esteve lá. Zero apagaria a passagem dele pela UTI — e
    // com ela o dispositivo que ele usou naquele dia.
    const { total } = pacienteDias([adm("222", "2026-12-05", "2026-12-05")], "2026-12-01", "2026-12-31");
    expect(total).toBe(1);
  });

  it("quem ainda está internado conta até o fim da janela", () => {
    const { total } = pacienteDias([adm("333", "2026-12-28", null)], "2026-12-01", "2026-12-31");
    expect(total).toBe(4); // 28, 29, 30, 31
  });

  it("recorta a internação que começou antes da janela", () => {
    const { total } = pacienteDias([adm("444", "2026-11-20", "2026-12-03")], "2026-12-01", "2026-12-31");
    expect(total).toBe(2); // 1 e 2 (dia 3 é alta)
  });

  it("devolve a ocupação por dia, que é o censo", () => {
    const { porDia } = pacienteDias(
      [adm("111", "2026-12-01", "2026-12-03"), adm("222", "2026-12-02", null)],
      "2026-12-01", "2026-12-03",
    );
    expect(porDia).toEqual({ "2026-12-01": 1, "2026-12-02": 2, "2026-12-03": 1 });
  });

  it("ignora admissão sem data em vez de quebrar a conta toda", () => {
    const { total } = pacienteDias(
      [adm("111", "2026-12-01", "2026-12-03"), { prontuario: "999", admissao_em: null }],
      "2026-12-01", "2026-12-31",
    );
    expect(total).toBe(2);
  });
});

describe("dispositivoDias", () => {
  const janela = ["2026-12-01", "2026-12-05"];

  it("conta o dispositivo só nos dias em que o registro diz que ele estava lá", () => {
    const a = [adm("111", "2026-12-01", "2026-12-04")];     // 3 paciente-dias
    const d = [
      dia("111", "2026-12-01", { vm: true, cvc: true }),
      dia("111", "2026-12-02", { vm: true }),
      dia("111", "2026-12-03", {}),
    ];
    const r = dispositivoDias(a, d, ...janela);
    expect(r.total).toBe(3);
    expect(r.registrados).toBe(3);
    expect(r.cegos).toBe(0);
    expect(r.vm).toBe(2);
    expect(r.cvc).toBe(1);
    expect(r.svd).toBe(0);
  });

  it("🔴 DIA SEM REGISTRO É DIA CEGO, NUNCA DIA SEM DISPOSITIVO", () => {
    // É a regra inteira do arquivo. Três dias de internação, um único
    // checklist preenchido. O ventilador não "deixou de existir" nos
    // outros dois: ninguém olhou.
    const a = [adm("111", "2026-12-01", "2026-12-04")];
    const d = [dia("111", "2026-12-01", { vm: true })];
    const r = dispositivoDias(a, d, ...janela);
    expect(r.total).toBe(3);
    expect(r.registrados).toBe(1);
    expect(r.cegos).toBe(2);
    expect(r.vm).toBe(1);
    // E o que NÃO pode acontecer: os 2 dias cegos virarem "2 dias sem VM".
    expect(r.vm + r.cegos).toBe(3);
  });

  it("não conta registro de outro paciente no dia certo", () => {
    const a = [adm("111", "2026-12-01", "2026-12-03")];
    const d = [dia("222", "2026-12-01", { vm: true }), dia("222", "2026-12-02", { vm: true })];
    const r = dispositivoDias(a, d, ...janela);
    expect(r.vm).toBe(0);
    expect(r.cegos).toBe(2);
  });

  it("não conta registro fora da internação", () => {
    // Checklist lançado no dia da alta (que não é paciente-dia) não entra.
    const a = [adm("111", "2026-12-01", "2026-12-02")];
    const d = [dia("111", "2026-12-01", { vm: true }), dia("111", "2026-12-02", { vm: true })];
    const r = dispositivoDias(a, d, ...janela);
    expect(r.total).toBe(1);
    expect(r.vm).toBe(1);
  });

  it("aceita a coluna chamada `data` além de `dia`", () => {
    const a = [adm("111", "2026-12-01", "2026-12-02")];
    const r = dispositivoDias(a, [{ prontuario: "111", data: "2026-12-01", vm: true }], ...janela);
    expect(r.vm).toBe(1);
  });

  it("só conta dispositivo marcado com `true`, não com texto nem com 1", () => {
    // Campo vindo da rede como "false" (string) é verdadeiro em JS. Aqui
    // não: a marca do dispositivo tem de ser booleana de verdade.
    const a = [adm("111", "2026-12-01", "2026-12-02")];
    const r = dispositivoDias(a, [{ prontuario: "111", dia: "2026-12-01", vm: "false" }], ...janela);
    expect(r.vm).toBe(0);
    expect(r.registrados).toBe(1);
  });
});

describe("reinternacoes24h", () => {
  it("acha a volta em menos de 24 h e diz em quantas horas", () => {
    const a = [
      { prontuario: "111", iniciais: "JS", admissao_em: "2026-12-01T08:00:00-03:00", alta_em: "2026-12-05T10:00:00-03:00" },
      { prontuario: "111", iniciais: "JS", admissao_em: "2026-12-05T22:00:00-03:00", alta_em: null, leito: "UTI-03" },
    ];
    const r = reinternacoes24h(a, "2026-12-01", "2026-12-31");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ prontuario: "111", horas: 12, leito: "UTI-03" });
  });

  it("volta depois de 24 h não é reinternação de 24 h", () => {
    const a = [
      { prontuario: "111", admissao_em: "2026-12-01T08:00:00-03:00", alta_em: "2026-12-05T10:00:00-03:00" },
      { prontuario: "111", admissao_em: "2026-12-06T11:00:00-03:00", alta_em: null },
    ];
    expect(reinternacoes24h(a, "2026-12-01", "2026-12-31")).toHaveLength(0);
  });

  it("nomeia quem voltou, em vez de devolver só a contagem", () => {
    // Contagem de reinternação não faz ninguém agir; o caso, sim —
    // é o mesmo motivo dos cartões nominais da Torre.
    const a = [
      { prontuario: "777", iniciais: "MA", admissao_em: "2026-12-02T08:00:00-03:00", alta_em: "2026-12-03T09:00:00-03:00" },
      { prontuario: "777", iniciais: "MA", admissao_em: "2026-12-03T20:00:00-03:00", alta_em: null },
    ];
    expect(reinternacoes24h(a, "2026-12-01", "2026-12-31")[0].iniciais).toBe("MA");
  });

  it("não confunde pacientes diferentes", () => {
    const a = [
      { prontuario: "111", admissao_em: "2026-12-01T08:00:00-03:00", alta_em: "2026-12-05T10:00:00-03:00" },
      { prontuario: "222", admissao_em: "2026-12-05T12:00:00-03:00", alta_em: null },
    ];
    expect(reinternacoes24h(a, "2026-12-01", "2026-12-31")).toHaveLength(0);
  });

  it("alta sem registro não gera reinternação fantasma", () => {
    const a = [
      { prontuario: "111", admissao_em: "2026-12-01T08:00:00-03:00", alta_em: null },
      { prontuario: "111", admissao_em: "2026-12-05T12:00:00-03:00", alta_em: null },
    ];
    expect(reinternacoes24h(a, "2026-12-01", "2026-12-31")).toHaveLength(0);
  });
});

describe("diasSemRegistro", () => {
  it("diz QUAL paciente em QUAL dia — uma tarefa, não um resmungo", () => {
    const a = [adm("111", "2026-12-01", "2026-12-04")];
    const d = [dia("111", "2026-12-02")];
    const faltam = diasSemRegistro(a, d, "2026-12-01", "2026-12-31");
    expect(faltam.map(f => f.dia)).toEqual(["2026-12-01", "2026-12-03"]);
    expect(faltam[0].prontuario).toBe("111");
  });

  it("nada falta quando tudo está preenchido", () => {
    const a = [adm("111", "2026-12-01", "2026-12-03")];
    const d = [dia("111", "2026-12-01"), dia("111", "2026-12-02")];
    expect(diasSemRegistro(a, d, "2026-12-01", "2026-12-31")).toEqual([]);
  });
});

describe("indicadoresDoPeriodo", () => {
  const de = "2026-12-01", ate = "2026-12-31";

  it("entrega os dez indicadores da IN 4/2010, na ordem", () => {
    const r = indicadoresDoPeriodo({ admissoes: [], dias: [], infeccoes: [], de, ate });
    expect(r.lista).toHaveLength(10);
    expect(r.lista.map(i => i.nome)).toEqual([
      "Taxa de mortalidade absoluta",
      "Taxa de mortalidade estimada",
      "Tempo médio de permanência",
      "Taxa de reinternação em 24 h",
      "Taxa de utilização de ventilação mecânica",
      "Densidade de incidência de PAV",
      "Taxa de utilização de cateter venoso central",
      "Densidade de incidência de IPCS",
      "Taxa de utilização de cateter vesical de demora",
      "Densidade de incidência de ITU",
    ]);
  });

  it("🔴 UTI VAZIA NÃO DÁ 0%: dá `null`", () => {
    // Zero por cento de mortalidade num mês sem nenhuma saída é a
    // mentira clássica do painel. `taxa()` já devolve null; aqui o teste
    // garante que ninguém troque por `|| 0` na tela.
    const r = indicadoresDoPeriodo({ admissoes: [], dias: [], infeccoes: [], de, ate });
    for (const i of r.lista) expect(i.valor).toBe(null);
    expect(r.lista.every(i => i.confiavel === false)).toBe(true);
  });

  it("calcula a densidade de PAV sobre VM-dia e marca confiável quando não há buraco", () => {
    const admissoes = [adm("111", "2026-12-01", "2026-12-11")];  // 10 paciente-dias
    const dias = [];
    for (let i = 1; i <= 10; i++) dias.push(dia("111", `2026-12-${String(i).padStart(2, "0")}`, { vm: true }));
    const r = indicadoresDoPeriodo({ admissoes, dias, infeccoes: [{ tipo: "PAV" }], de, ate });

    const pav = r.lista.find(i => i.nome === "Densidade de incidência de PAV");
    expect(pav.denominador).toBe(10);
    expect(pav.valor).toBe(100);            // 1 ÷ 10 × 1000
    expect(pav.confiavel).toBe(true);

    const uso = r.lista.find(i => i.nome === "Taxa de utilização de ventilação mecânica");
    expect(uso.valor).toBe(100);
    expect(r.diasCegos).toBe(0);
    expect(r.cobertura).toBe(1);
  });

  it("🔴 UM ÚNICO DIA CEGO JÁ DERRUBA `confiavel` — e o número fica, com o aviso", () => {
    // O indicador continua aparecendo (esconder não ajuda a CCIH), mas
    // deixa de poder ser comparado com o mês passado sem ressalva.
    const admissoes = [adm("111", "2026-12-01", "2026-12-11")];
    const dias = [];
    for (let i = 1; i <= 9; i++) dias.push(dia("111", `2026-12-${String(i).padStart(2, "0")}`, { vm: true }));
    const r = indicadoresDoPeriodo({ admissoes, dias, infeccoes: [{ tipo: "PAV" }], de, ate });

    const pav = r.lista.find(i => i.nome === "Densidade de incidência de PAV");
    expect(pav.denominador).toBe(9);        // só os dias que alguém olhou
    expect(pav.diasCegos).toBe(1);
    expect(pav.confiavel).toBe(false);
    expect(pav.valor).not.toBe(null);
    expect(r.cobertura).toBeCloseTo(0.9, 5);

    // E a taxa de utilização usa paciente-dia (10) no denominador, que é
    // a definição da norma — por isso ela cai para 90% sem que ninguém
    // tenha extubado paciente nenhum. O aviso é o que salva a leitura.
    const uso = r.lista.find(i => i.nome === "Taxa de utilização de ventilação mecânica");
    expect(uso.denominador).toBe(10);
    expect(uso.valor).toBe(90);
    expect(uso.confiavel).toBe(false);
  });

  it("a mortalidade estimada é declarada como não calculada, com o motivo", () => {
    // 🔴 Não é bug: a equação regional do SAPS 3 divergia entre as fontes
    // públicas no sinal do intercepto, e esse número alimenta a razão de
    // mortalidade padronizada. Melhor vazio e explicado que errado.
    const r = indicadoresDoPeriodo({ admissoes: [], dias: [], infeccoes: [], de, ate });
    const est = r.lista.find(i => i.nome === "Taxa de mortalidade estimada");
    expect(est.valor).toBe(null);
    expect(est.nota).toMatch(/SAPS 3/);
  });

  it("mortalidade absoluta é óbito sobre SAÍDA, não sobre internado", () => {
    const admissoes = [
      adm("111", "2026-12-01", "2026-12-05", { desfecho: "obito" }),
      adm("222", "2026-12-01", "2026-12-06", { desfecho: "alta" }),
      adm("333", "2026-12-02", null),            // ainda internado: não é saída
    ];
    const r = indicadoresDoPeriodo({ admissoes, dias: [], infeccoes: [], de, ate });
    const m = r.lista.find(i => i.nome === "Taxa de mortalidade absoluta");
    expect(m.denominador).toBe(2);
    expect(m.numerador).toBe(1);
    expect(m.valor).toBe(50);
  });

  it("o tempo médio de permanência conta só quem saiu", () => {
    const admissoes = [
      adm("111", "2026-12-01", "2026-12-05"),    // 4 dias
      adm("222", "2026-12-01", "2026-12-03"),    // 2 dias
      adm("333", "2026-12-01", null),            // sem alta: fora da média
    ];
    const r = indicadoresDoPeriodo({ admissoes, dias: [], infeccoes: [], de, ate });
    const p = r.lista.find(i => i.nome === "Tempo médio de permanência");
    expect(p.denominador).toBe(2);
    expect(p.valor).toBe(3);
  });

  it("a infecção vem do SCIH; este motor só põe o denominador", () => {
    // Duas PAV e uma ITU no mês. Se este arquivo recontasse infecção a
    // partir de outro lugar, o hospital teria dois números oficiais para
    // a mesma pergunta.
    const admissoes = [adm("111", "2026-12-01", "2026-12-11")];
    const dias = [];
    for (let i = 1; i <= 10; i++) dias.push(dia("111", `2026-12-${String(i).padStart(2, "0")}`, { vm: true, svd: true }));
    const r = indicadoresDoPeriodo({
      admissoes, dias,
      infeccoes: [{ tipo: "PAV" }, { tipo: "PAV" }, { tipo: "ITU" }],
      de, ate,
    });
    expect(r.lista.find(i => i.nome === "Densidade de incidência de PAV").numerador).toBe(2);
    expect(r.lista.find(i => i.nome === "Densidade de incidência de ITU").numerador).toBe(1);
    expect(r.lista.find(i => i.nome === "Densidade de incidência de IPCS").numerador).toBe(0);
  });

  it("não quebra com entrada faltando — devolve o esqueleto", () => {
    const r = indicadoresDoPeriodo({ de, ate });
    expect(r.lista).toHaveLength(10);
    expect(r.pacienteDias).toBe(0);
  });
});
