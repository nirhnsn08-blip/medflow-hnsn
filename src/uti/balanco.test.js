import { describe, it, expect } from "vitest";
import {
  VIAS, VIAS_ENTRADA, VIAS_SAIDA, TURNOS, turnoDe,
  somar, porTurno, de24h, acumulado, diureseHoraria, insensivelEstimada,
} from "./balanco.js";

const l = (via, volume_ml, momento) => ({ via, volume_ml, momento });

describe("catálogo de vias", () => {
  it("toda via sabe se é entrada ou saída", () => {
    for (const v of VIAS_ENTRADA) expect(VIAS[v.chave].sentido).toBe("entrada");
    for (const v of VIAS_SAIDA)   expect(VIAS[v.chave].sentido).toBe("saida");
  });
  it("a perda insensível é a ÚNICA marcada como estimada", () => {
    const estimadas = Object.values(VIAS).filter(v => v.estimada).map(v => v.chave);
    expect(estimadas).toEqual(["insensivel"]);
  });
  it("dreno pede o sítio — dois drenos não somam cegos num só", () => {
    expect(VIAS.dreno.pedeSitio).toBe(true);
  });
});

describe("turnoDe", () => {
  it("manhã, tarde e noite pelas horas", () => {
    expect(turnoDe("2026-12-09T08:00:00").turno).toBe("manha");
    expect(turnoDe("2026-12-09T14:30:00").turno).toBe("tarde");
    expect(turnoDe("2026-12-09T21:00:00").turno).toBe("noite");
  });

  it("🔴 02h DA MADRUGADA PERTENCE AO PLANTÃO DA NOITE DE ONTEM", () => {
    // Se o lançamento das 02h de quarta caísse no dia de quarta, o turno
    // da noite de terça "não teria lançado nada" e a manhã de quarta
    // receberia o dobro. É o erro que um `if` de hora comete.
    const r = turnoDe("2026-12-09T02:00:00");
    expect(r.turno).toBe("noite");
    expect(r.diaPlantao).toBe("2026-12-08");
  });

  it("06h59 ainda é a noite de ontem; 07h00 já é a manhã de hoje", () => {
    expect(turnoDe("2026-12-09T06:59:00").diaPlantao).toBe("2026-12-08");
    expect(turnoDe("2026-12-09T07:00:00").diaPlantao).toBe("2026-12-09");
  });

  it("atravessa a virada do mês", () => {
    expect(turnoDe("2026-12-01T03:00:00").diaPlantao).toBe("2026-11-30");
  });

  it("momento inválido não inventa turno", () => {
    expect(turnoDe(null).turno).toBe(null);
    expect(turnoDe("qualquer").turno).toBe(null);
  });
});

describe("somar", () => {
  it("separa entrada de saída e fecha o balanço", () => {
    const r = somar([
      l("soro", 1000, "2026-12-09T08:00:00"),
      l("dieta_enteral", 500, "2026-12-09T09:00:00"),
      l("diurese", 1200, "2026-12-09T10:00:00"),
    ]);
    expect(r.entradas).toBe(1500);
    expect(r.saidas).toBe(1200);
    expect(r.balanco).toBe(300);
  });

  it("🔴 SEM LANÇAMENTO O BALANÇO É null, NÃO ZERO", () => {
    // Balanço zero é entrada igual à saída — um achado clínico. Plantão
    // em branco é plantão em branco, e o paciente "equilibrado" porque
    // ninguém anotou é o erro que este arquivo existe para impedir.
    const r = somar([]);
    expect(r.balanco).toBe(null);
    expect(r.entradas).toBe(null);
    expect(r.vazio).toBe(true);
  });

  it("guarda o total por via, para a conta poder ser auditada", () => {
    const r = somar([
      l("dreno", 150, "2026-12-09T08:00:00"),
      l("dreno", 100, "2026-12-09T16:00:00"),
      l("diurese", 900, "2026-12-09T10:00:00"),
    ]);
    expect(r.porVia).toEqual({ dreno: 250, diurese: 900 });
  });

  it("diz quanto da saída é ESTIMADA", () => {
    const r = somar([
      l("diurese", 1000, "2026-12-09T10:00:00"),
      l("insensivel", 840, "2026-12-09T10:00:00"),
    ]);
    expect(r.saidas).toBe(1840);
    expect(r.estimado).toBe(840);
  });

  it("descarta lançamento sem volume, com volume negativo ou de via desconhecida", () => {
    const r = somar([
      l("soro", 1000, "2026-12-09T08:00:00"),
      l("soro", null, "2026-12-09T08:00:00"),
      l("soro", -500, "2026-12-09T08:00:00"),
      l("teletransporte", 999, "2026-12-09T08:00:00"),
    ]);
    expect(r.entradas).toBe(1000);
    expect(r.lancamentos).toBe(1);
  });

  it("não quebra sem argumento", () => {
    expect(somar().balanco).toBe(null);
    expect(somar(null).vazio).toBe(true);
  });
});

describe("porTurno", () => {
  const lanc = [
    l("soro", 600, "2026-12-08T09:00:00"),      // manhã
    l("diurese", 400, "2026-12-08T11:00:00"),   // manhã
    l("soro", 600, "2026-12-08T22:00:00"),      // noite
    l("diurese", 300, "2026-12-09T03:00:00"),   // noite de ONTEM
    l("soro", 100, "2026-12-09T09:00:00"),      // manhã do dia seguinte
  ];

  it("fecha cada turno com o que é dele", () => {
    const t = porTurno(lanc, "2026-12-08");
    const m = t.find(x => x.chave === "manha");
    const n = t.find(x => x.chave === "noite");
    expect(m.balanco).toBe(200);
    expect(n.balanco).toBe(300);    // 600 de soro − 300 de diurese das 03h
  });

  it("🔴 DEVOLVE OS TRÊS TURNOS SEMPRE, inclusive o vazio", () => {
    // Omitir o turno em branco esconde exatamente o que precisa aparecer
    // na passagem de plantão.
    const t = porTurno(lanc, "2026-12-08");
    expect(t).toHaveLength(3);
    expect(t.map(x => x.chave)).toEqual(TURNOS.map(x => x.chave));
    const tarde = t.find(x => x.chave === "tarde");
    expect(tarde.vazio).toBe(true);
    expect(tarde.balanco).toBe(null);
  });
});

describe("de24h", () => {
  it("soma o dia e NOMEIA os turnos furados", () => {
    const r = de24h([
      l("soro", 1000, "2026-12-08T09:00:00"),
      l("diurese", 800, "2026-12-08T11:00:00"),
    ], "2026-12-08");
    expect(r.balanco).toBe(200);
    expect(r.turnosVazios).toEqual(["Tarde", "Noite"]);
    expect(r.turnosPreenchidos).toBe(1);
    expect(r.confiavel).toBe(false);
  });

  it("dia com os três turnos lançados é confiável", () => {
    const r = de24h([
      l("soro", 500, "2026-12-08T09:00:00"),
      l("soro", 500, "2026-12-08T15:00:00"),
      l("soro", 500, "2026-12-08T21:00:00"),
    ], "2026-12-08");
    expect(r.confiavel).toBe(true);
    expect(r.turnosVazios).toEqual([]);
    expect(r.balanco).toBe(1500);
  });
});

describe("🔴 acumulado — o número que a UTI quase nunca olha", () => {
  const dias = ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09"];
  // +800 mL por dia: aceitável em qualquer dia isolado.
  const lanc = dias.flatMap(d => [
    l("soro", 2000, `${d}T09:00:00`),
    l("diurese", 1200, `${d}T11:00:00`),
    l("soro", 0, `${d}T15:00:00`),
    l("soro", 0, `${d}T21:00:00`),
  ]);

  it("mostra que seis dias de +800 mL são +4,8 L", () => {
    const r = acumulado(lanc, dias);
    expect(r.linha[0].balanco).toBe(800);
    expect(r.linha[0].acumulado).toBe(800);
    expect(r.linha[5].balanco).toBe(800);
    expect(r.linha[5].acumulado).toBe(4800);
    expect(r.total).toBe(4800);
  });

  it("conta os turnos furados de todo o período — o quanto do acumulado é chute", () => {
    const soMinhas = [l("soro", 1000, "2026-12-04T09:00:00")];
    const r = acumulado(soMinhas, dias);
    expect(r.diasComDado).toBe(1);
    // 2 turnos do dia 4 + 3 turnos de cada um dos outros cinco dias.
    expect(r.turnosFurados).toBe(17);
    expect(r.confiavel).toBe(false);
  });

  it("dia sem nada tem balanço null e não move o acumulado", () => {
    const r = acumulado([l("soro", 1000, "2026-12-05T09:00:00")], dias);
    expect(r.linha[0].balanco).toBe(null);
    expect(r.linha[0].acumulado).toBe(null);
    expect(r.linha[1].acumulado).toBe(1000);
    expect(r.linha[2].acumulado).toBe(1000);
  });

  it("período sem lançamento nenhum tem total null, não zero", () => {
    const r = acumulado([], dias);
    expect(r.total).toBe(null);
    expect(r.diasComDado).toBe(0);
  });
});

describe("diureseHoraria", () => {
  it("🔴 O MESMO VOLUME É BOM NUM PACIENTE E OLIGÚRIA NO OUTRO", () => {
    // 1.200 mL em 24 h: 1,0 mL/kg/h com 50 kg, 0,45 com 110 kg. O volume
    // absoluto, que é o que a enfermaria anota, não distingue os dois.
    expect(diureseHoraria(1200, 50).classificacao).toBe("normal");
    expect(diureseHoraria(1200, 110).classificacao).toBe("oligúria");
  });

  it("marca oligúria grave abaixo de 0,3", () => {
    const r = diureseHoraria(300, 70);
    expect(r.valor).toBe(0.18);
    expect(r.classificacao).toBe("oligúria grave");
    expect(r.nivel).toBe("vermelho");
  });

  it("marca poliúria acima de 3", () => {
    expect(diureseHoraria(6000, 70).classificacao).toBe("poliúria");
  });

  it("sem peso NÃO calcula, e diz por quê", () => {
    const r = diureseHoraria(1200, null);
    expect(r.valor).toBe(null);
    expect(r.porQue).toMatch(/peso/);
  });

  it("sem diurese lançada é null, não zero", () => {
    expect(diureseHoraria(null, 70).valor).toBe(null);
  });

  it("aceita janela diferente de 24 h — a conta do turno de 6 h", () => {
    expect(diureseHoraria(210, 70, 6).valor).toBe(0.5);
  });
});

describe("insensivelEstimada", () => {
  it("0,5 mL/kg/h em 24 h", () => {
    const r = insensivelEstimada(70, 24);
    expect(r.valor).toBe(840);
    expect(r.estimada).toBe(true);
  });

  it("acresce 10% por grau acima de 37 °C", () => {
    const r = insensivelEstimada(70, 24, 39);
    expect(r.valor).toBe(1008);           // 840 + 20%
    expect(r.acrescimoFebre).toBe(168);
  });

  it("temperatura normal não acresce", () => {
    expect(insensivelEstimada(70, 24, 36.5).valor).toBe(840);
  });

  it("🔴 vem SEMPRE marcada como estimativa, mesmo no caminho do erro", () => {
    // A tela que apagar essa marca transforma chute fundamentado em
    // medida, e é assim que alguém suspende volume pela casa decimal.
    expect(insensivelEstimada(70).estimada).toBe(true);
    expect(insensivelEstimada(null).estimada).toBe(true);
    expect(insensivelEstimada(null).valor).toBe(null);
  });
});
