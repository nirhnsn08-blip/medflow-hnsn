import { describe, it, expect } from "vitest";
import {
  DROGAS, ORDEM_DROGAS, concentracao, doseDaVazao, vazaoDaDose, resumoDeInfusoes,
} from "./vasoativas.js";

describe("DROGAS — o catálogo", () => {
  it("toda droga da ordem existe, e toda droga do catálogo está na ordem", () => {
    for (const k of ORDEM_DROGAS) expect(DROGAS[k], k).toBeTruthy();
    expect(ORDEM_DROGAS.length).toBe(Object.keys(DROGAS).length);
  });

  it("🔴 CADA DROGA CARREGA A SUA UNIDADE — não há unidade do sistema", () => {
    // É a tese do arquivo. Minuto e hora diferem por 60; com e sem peso
    // diferem pelo peso. Um campo único de unidade convida ao erro.
    expect(DROGAS.noradrenalina.unidade).toBe("µg/kg/min");
    expect(DROGAS.fentanil.unidade).toBe("µg/kg/h");
    expect(DROGAS.midazolam.unidade).toBe("mg/kg/h");
    expect(DROGAS.nitroglicerina.unidade).toBe("µg/min");
    expect(DROGAS.vasopressina.unidade).toBe("U/min");
  });

  it("as duas drogas SEM peso estão marcadas como tal", () => {
    const semPeso = Object.entries(DROGAS).filter(([, d]) => !d.porPeso).map(([k]) => k);
    expect(semPeso.sort()).toEqual(["nitroglicerina", "vasopressina"]);
  });

  it("toda droga tem faixa, e a usual cabe dentro da descrita", () => {
    for (const [k, d] of Object.entries(DROGAS)) {
      expect(d.faixa, k).toHaveLength(2);
      expect(d.faixa[0], k).toBeLessThan(d.faixa[1]);
      if (d.faixaUsual) {
        expect(d.faixaUsual[0], k).toBeGreaterThanOrEqual(d.faixa[0]);
        expect(d.faixaUsual[1], k).toBeLessThanOrEqual(d.faixa[1]);
      }
    }
  });

  it("o nitroprussiato avisa que é fotossensível", () => {
    expect(DROGAS.nitroprussiato.alerta).toMatch(/FOTOSSENSÍVEL/);
  });
});

describe("concentracao", () => {
  it("mg em mL vira µg/mL", () => {
    const c = concentracao({ mg: 16, volume_ml: 250 });
    expect(c.valor).toBe(64);
    expect(c.unidade).toBe("µg/mL");
  });
  it("unidades internacionais ficam em U/mL", () => {
    const c = concentracao({ unidades: 20, volume_ml: 100 });
    expect(c.valor).toBe(0.2);
    expect(c.unidade).toBe("U/mL");
  });
  it("sem volume ou sem droga não calcula", () => {
    expect(concentracao({ mg: 16 }).valor).toBe(null);
    expect(concentracao({ volume_ml: 250 }).valor).toBe(null);
    expect(concentracao({ mg: 16, volume_ml: 0 }).valor).toBe(null);
  });
});

describe("doseDaVazao — conferida contra doses de beira de leito", () => {
  it("noradrenalina 16 mg/250 mL a 10 mL/h em 70 kg ≈ 0,15 µg/kg/min", () => {
    const r = doseDaVazao({ droga: "noradrenalina", vazao_ml_h: 10, peso_kg: 70 });
    expect(r.valor).toBeCloseTo(0.152, 3);
    expect(r.unidade).toBe("µg/kg/min");
    expect(r.nivel).toBe("verde");
  });

  it("dobutamina 250 mg/250 mL a 21 mL/h em 70 kg = 5 µg/kg/min", () => {
    expect(doseDaVazao({ droga: "dobutamina", vazao_ml_h: 21, peso_kg: 70 }).valor).toBe(5);
  });

  it("fentanil 1.500 µg/100 mL a 10 mL/h em 70 kg ≈ 2,1 µg/kg/HORA", () => {
    const r = doseDaVazao({ droga: "fentanil", vazao_ml_h: 10, peso_kg: 70 });
    expect(r.valor).toBeCloseTo(2.143, 3);
    expect(r.unidade).toBe("µg/kg/h");
  });

  it("midazolam 150 mg/150 mL a 7 mL/h em 70 kg = 0,1 mg/kg/h", () => {
    const r = doseDaVazao({ droga: "midazolam", vazao_ml_h: 7, peso_kg: 70 });
    expect(r.valor).toBe(0.1);
    expect(r.unidade).toBe("mg/kg/h");
  });

  it("propofol 1% a 21 mL/h em 70 kg = 3 mg/kg/h", () => {
    expect(doseDaVazao({ droga: "propofol", vazao_ml_h: 21, peso_kg: 70 }).valor).toBe(3);
  });

  it("🔴 nitroglicerina 50 mg/250 mL a 15 mL/h = 50 µg/min, E O PESO NÃO ENTRA", () => {
    // Com e sem peso de 70 kg tem de dar o MESMO número. Se entrasse, a
    // dose sairia setenta vezes menor.
    const sem = doseDaVazao({ droga: "nitroglicerina", vazao_ml_h: 15 });
    const com = doseDaVazao({ droga: "nitroglicerina", vazao_ml_h: 15, peso_kg: 70 });
    expect(sem.valor).toBe(50);
    expect(com.valor).toBe(50);
  });

  it("vasopressina 20 U/100 mL a 12 mL/h = 0,04 U/min, sem peso", () => {
    const r = doseDaVazao({ droga: "vasopressina", vazao_ml_h: 12 });
    expect(r.valor).toBe(0.04);
    expect(r.unidade).toBe("U/min");
  });

  it("🔴 droga POR PESO sem peso informado NÃO calcula", () => {
    const r = doseDaVazao({ droga: "noradrenalina", vazao_ml_h: 10 });
    expect(r.valor).toBe(null);
    expect(r.porQue).toMatch(/sem o peso/);
  });

  it("droga fora do catálogo devolve recusa, nunca um número", () => {
    const r = doseDaVazao({ droga: "xarope_de_groselha", vazao_ml_h: 10, peso_kg: 70 });
    expect(r.valor).toBe(null);
    expect(r.porQue).toMatch(/não está no catálogo/);
  });

  it("vazão em branco não é vazão zero", () => {
    expect(doseDaVazao({ droga: "noradrenalina", peso_kg: 70 }).valor).toBe(null);
  });

  it("vazão zero DIGITADA calcula zero — bomba parada é um dado", () => {
    expect(doseDaVazao({ droga: "noradrenalina", vazao_ml_h: 0, peso_kg: 70 }).valor).toBe(0);
  });

  it("aceita diluição diferente da padrão", () => {
    // Dobro da concentração, mesma vazão: dobro da dose.
    const r = doseDaVazao({
      droga: "noradrenalina", vazao_ml_h: 10, peso_kg: 70,
      diluicao: { mg: 32, volume_ml: 250 },
    });
    expect(r.valor).toBeCloseTo(0.305, 3);
  });

  it("marca dose acima da faixa usual e acima do máximo", () => {
    const alta = doseDaVazao({ droga: "noradrenalina", vazao_ml_h: 100, peso_kg: 70 });
    expect(alta.valor).toBeCloseTo(1.524, 3);
    expect(alta.nivel).toBe("laranja");
    expect(alta.aviso).toMatch(/Dose alta/);

    const absurda = doseDaVazao({ droga: "noradrenalina", vazao_ml_h: 300, peso_kg: 70 });
    expect(absurda.nivel).toBe("vermelho");
    expect(absurda.aviso).toMatch(/Acima do máximo/);
  });
});

describe("vazaoDaDose — o caminho de quem prescreve", () => {
  it("ida e volta fecham", () => {
    const vazao = vazaoDaDose({ droga: "noradrenalina", dose: 0.15, peso_kg: 70 });
    expect(vazao.valor).toBeCloseTo(9.84, 2);
    const volta = doseDaVazao({ droga: "noradrenalina", vazao_ml_h: vazao.valor, peso_kg: 70 });
    expect(volta.valor).toBeCloseTo(0.15, 2);
  });

  it("0,04 U/min de vasopressina pede 12 mL/h", () => {
    expect(vazaoDaDose({ droga: "vasopressina", dose: 0.04 }).valor).toBe(12);
  });

  it("🔴 UNIDADE TROCADA É RECUSADA, e a mensagem diz o fator", () => {
    // Pedir fentanil em µg/kg/MIN em vez de µg/kg/h é um fator 60. O
    // sistema não devolve um número plausível e errado.
    const r = vazaoDaDose({ droga: "fentanil", dose: 2, unidadeInformada: "µg/kg/min", peso_kg: 70 });
    expect(r.valor).toBe(null);
    expect(r.porQue).toMatch(/UNIDADE TROCADA/);
    expect(r.porQue).toMatch(/fator 60/);
  });

  it("🔴 pedir nitroglicerina POR QUILO é recusado", () => {
    const r = vazaoDaDose({ droga: "nitroglicerina", dose: 0.5, unidadeInformada: "µg/kg/min", peso_kg: 70 });
    expect(r.valor).toBe(null);
    expect(r.porQue).toMatch(/NÃO é dosada por quilo/);
  });

  it("unidade certa passa", () => {
    const r = vazaoDaDose({ droga: "fentanil", dose: 2, unidadeInformada: "µg/kg/h", peso_kg: 70 });
    expect(r.valor).toBeCloseTo(9.33, 2);
  });

  it("sem unidade informada, confia na da droga e calcula", () => {
    expect(vazaoDaDose({ droga: "dobutamina", dose: 5, peso_kg: 70 }).valor).toBe(21);
  });
});

describe("resumoDeInfusoes", () => {
  const infusoes = [
    { droga: "noradrenalina", vazao_ml_h: 100 },
    { droga: "vasopressina", vazao_ml_h: 12 },
    { droga: "fentanil", vazao_ml_h: 10 },
    { droga: "nitroprussiato", vazao_ml_h: 10 },
  ];

  it("conta vasopressor e sedativo e lista as doses altas", () => {
    const r = resumoDeInfusoes(infusoes, 70);
    expect(r.vasopressores).toBe(2);
    expect(r.linhas).toHaveLength(4);
    expect(r.emDoseAlta.map(l => l.droga)).toContain("noradrenalina");
  });

  it("carrega os alertas das drogas que têm", () => {
    const r = resumoDeInfusoes(infusoes, 70);
    const nitro = r.alertas.find(a => a.droga.match(/Nitroprussiato/));
    expect(nitro.alerta).toMatch(/FOTOSSENSÍVEL/);
  });

  it("🔴 NÃO SOMA os vasopressores num número só", () => {
    // Decisão deliberada: os fatores de equivalência divergem entre as
    // publicações, e um fator errado faria o paciente parecer menos
    // grave do que está. A visita lê droga por droga.
    const r = resumoDeInfusoes(infusoes, 70);
    expect(r.doseEquivalente).toBeUndefined();
    expect(r.noradrenalinaEquivalente).toBeUndefined();
  });

  it("conta quantas não deu para calcular, em vez de omitir", () => {
    const r = resumoDeInfusoes([{ droga: "noradrenalina", vazao_ml_h: 10 }], null);
    expect(r.semCalculo).toBe(1);
    expect(r.linhas[0].valor).toBe(null);
  });

  it("sem infusão nenhuma não quebra", () => {
    expect(resumoDeInfusoes(null, 70).linhas).toEqual([]);
  });
});
