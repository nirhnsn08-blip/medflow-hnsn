import { describe, it, expect } from "vitest";
import {
  SISTEMAS_SOFA, calcularSofa, deltaSofa, registrarSaps3,
  sofaRespiratorio, sofaCoagulacao, sofaHepatico, sofaCardiovascular,
  sofaNeurologico, sofaRenal, SAPS3_MIN, SAPS3_MAX,
} from "./gravidade.js";

describe("SISTEMAS_SOFA — o catálogo", () => {
  it("são os seis sistemas, na ordem da tabela original", () => {
    expect(SISTEMAS_SOFA.map(s => s.chave)).toEqual([
      "respiratorio", "coagulacao", "hepatico", "cardiovascular", "neurologico", "renal",
    ]);
  });
  it("cada sistema mostra o corte na tela, para poder ser auditado", () => {
    for (const s of SISTEMAS_SOFA) expect(s.corte).toMatch(/=0/);
  });
});

describe("sofaRespiratorio", () => {
  it("relação ≥400 é zero", () => {
    expect(sofaRespiratorio({ pao2: 100, fio2: 0.21 })).toBe(0);
  });
  it("aceita FiO₂ em fração E em porcentagem — a beira do leito escreve dos dois jeitos", () => {
    // 0,5 e 50 têm de dar o MESMO ponto. Quem só aceitasse fração leria
    // "FiO₂ 50" como cinquenta vezes o ar ambiente e devolveria uma
    // relação absurda — e absurdo alto some como "zero ponto".
    expect(sofaRespiratorio({ pao2: 200, fio2: 0.5 })).toBe(0);   // 400 → 0
    expect(sofaRespiratorio({ pao2: 200, fio2: 50 })).toBe(0);
    expect(sofaRespiratorio({ pao2: 90, fio2: 0.5 })).toBe(2);    // 180 → <200 sem suporte = 2
    expect(sofaRespiratorio({ pao2: 90, fio2: 50 })).toBe(2);
  });
  it("🔴 pontos 3 e 4 EXIGEM suporte ventilatório", () => {
    // Sem suporte, relação 150 fica em 2: é a tabela original. Pontuar 3
    // sem ventilador infla o SOFA de quem está em cateter nasal.
    expect(sofaRespiratorio({ pao2: 75, fio2: 0.5 })).toBe(2);
    expect(sofaRespiratorio({ pao2: 75, fio2: 0.5, suporte_ventilatorio: true })).toBe(3);
    expect(sofaRespiratorio({ pao2: 40, fio2: 0.5, suporte_ventilatorio: true })).toBe(4);
  });
  it("sem gasometria devolve null, não zero", () => {
    expect(sofaRespiratorio({ fio2: 0.5 })).toBe(null);
    expect(sofaRespiratorio({ pao2: 80 })).toBe(null);
    expect(sofaRespiratorio({})).toBe(null);
  });
  it("FiO₂ zero não vira divisão por zero", () => {
    expect(sofaRespiratorio({ pao2: 80, fio2: 0 })).toBe(null);
  });
});

describe("sofaCoagulacao / sofaHepatico / sofaNeurologico", () => {
  it("plaquetas nos cinco degraus", () => {
    expect(sofaCoagulacao({ plaquetas: 200 })).toBe(0);
    expect(sofaCoagulacao({ plaquetas: 149 })).toBe(1);
    expect(sofaCoagulacao({ plaquetas: 99 })).toBe(2);
    expect(sofaCoagulacao({ plaquetas: 49 })).toBe(3);
    expect(sofaCoagulacao({ plaquetas: 19 })).toBe(4);
  });
  it("bilirrubina nos cinco degraus", () => {
    expect(sofaHepatico({ bilirrubina: 1 })).toBe(0);
    expect(sofaHepatico({ bilirrubina: 1.2 })).toBe(1);
    expect(sofaHepatico({ bilirrubina: 2 })).toBe(2);
    expect(sofaHepatico({ bilirrubina: 6 })).toBe(3);
    expect(sofaHepatico({ bilirrubina: 12 })).toBe(4);
  });
  it("Glasgow nos cinco degraus", () => {
    expect(sofaNeurologico({ glasgow: 15 })).toBe(0);
    expect(sofaNeurologico({ glasgow: 13 })).toBe(1);
    expect(sofaNeurologico({ glasgow: 10 })).toBe(2);
    expect(sofaNeurologico({ glasgow: 6 })).toBe(3);
    expect(sofaNeurologico({ glasgow: 5 })).toBe(4);
  });
  it("nenhum dos três chuta zero quando o exame não foi feito", () => {
    expect(sofaCoagulacao({})).toBe(null);
    expect(sofaHepatico({ bilirrubina: "" })).toBe(null);
    expect(sofaNeurologico({ glasgow: null })).toBe(null);
  });
});

describe("sofaCardiovascular", () => {
  it("PAM boa sem droga é zero; PAM baixa sem droga é 1", () => {
    expect(sofaCardiovascular({ pam_mmhg: 80 })).toBe(0);
    expect(sofaCardiovascular({ pam_mmhg: 65 })).toBe(1);
  });
  it("🔴 a DROGA vale mais que a PAM", () => {
    // PAM 85 com noradrenalina correndo não é 0 ponto: a pressão está
    // sendo sustentada. Avaliar PAM primeiro seria o erro clássico.
    expect(sofaCardiovascular({ pam_mmhg: 85, noradrenalina: 0.05 })).toBe(3);
    expect(sofaCardiovascular({ pam_mmhg: 85, noradrenalina: 0.5 })).toBe(4);
    expect(sofaCardiovascular({ pam_mmhg: 85, dobutamina: 5 })).toBe(2);
  });
  it("dopamina nos três degraus", () => {
    expect(sofaCardiovascular({ pam_mmhg: 70, dopamina: 4 })).toBe(2);
    expect(sofaCardiovascular({ pam_mmhg: 70, dopamina: 10 })).toBe(3);
    expect(sofaCardiovascular({ pam_mmhg: 70, dopamina: 20 })).toBe(4);
  });
  it("sem PAM e sem droga devolve null", () => {
    expect(sofaCardiovascular({})).toBe(null);
  });
});

describe("sofaRenal", () => {
  it("vale o PIOR entre creatinina e diurese", () => {
    // 🔴 Anúria com creatinina ainda normal é 4 ponto. A creatinina
    // sozinha perde as primeiras 24 h da lesão renal aguda.
    expect(sofaRenal({ creatinina: 0.9, diurese_24h: 150 })).toBe(4);
    expect(sofaRenal({ creatinina: 4, diurese_24h: 2000 })).toBe(3);
  });
  it("creatinina nos degraus", () => {
    expect(sofaRenal({ creatinina: 1 })).toBe(0);
    expect(sofaRenal({ creatinina: 1.2 })).toBe(1);
    expect(sofaRenal({ creatinina: 2 })).toBe(2);
    expect(sofaRenal({ creatinina: 3.5 })).toBe(3);
    expect(sofaRenal({ creatinina: 5 })).toBe(4);
  });
  it("sem creatinina e sem diurese devolve null", () => {
    expect(sofaRenal({})).toBe(null);
  });
  it("só a diurese já pontua", () => {
    expect(sofaRenal({ diurese_24h: 400 })).toBe(3);
    expect(sofaRenal({ diurese_24h: 1800 })).toBe(0);
  });
});

describe("calcularSofa", () => {
  const completo = {
    pao2: 80, fio2: 0.4, suporte_ventilatorio: true,   // 200 → 2
    plaquetas: 90,                                      // 2
    bilirrubina: 3,                                     // 2
    pam_mmhg: 60,                                            // 1
    glasgow: 11,                                        // 2
    creatinina: 2.5,                                    // 2
  };

  it("soma os seis e se declara completo", () => {
    const r = calcularSofa(completo);
    expect(r.total).toBe(11);
    expect(r.completo).toBe(true);
    expect(r.faltando).toEqual([]);
    expect(r.medidos).toBe(6);
    expect(r.maximoPossivel).toBe(24);
  });

  it("🔴 SISTEMA NÃO MEDIDO NÃO VALE ZERO — e o SOFA se declara parcial", () => {
    // SOFA 9 com dois sistemas sem coleta não é SOFA 9: é SOFA 9 de
    // quatro sistemas. Zero ponto significa "órgão funcionando".
    const { plaquetas: _p, bilirrubina: _b, ...semLab } = completo;
    const r = calcularSofa(semLab);
    expect(r.total).toBe(7);
    expect(r.completo).toBe(false);
    expect(r.faltando).toEqual(["coagulacao", "hepatico"]);
    expect(r.medidos).toBe(4);
    expect(r.maximoPossivel).toBe(16);
    expect(r.porSistema.coagulacao).toBe(null);
  });

  it("🔴 SOFA sem NENHUMA medida é null, não zero", () => {
    // SOFA zero é paciente com os seis órgãos funcionando. Paciente sem
    // exame nenhum não é paciente saudável.
    const r = calcularSofa({});
    expect(r.total).toBe(null);
    expect(r.medidos).toBe(0);
    expect(r.faltando).toHaveLength(6);
  });

  it("não quebra sem argumento", () => {
    expect(calcularSofa().total).toBe(null);
  });
});

describe("deltaSofa", () => {
  const seis = { pao2: 80, fio2: 0.4, plaquetas: 200, bilirrubina: 1, pam_mmhg: 80, glasgow: 15, creatinina: 1 };

  it("compara dois dias completos e diz se piorou", () => {
    const ontem = calcularSofa(seis);
    const hoje = calcularSofa({ ...seis, plaquetas: 40 });   // +3
    const d = deltaSofa(hoje, ontem);
    expect(d.comparavel).toBe(true);
    expect(d.delta).toBe(3);
    expect(d.piorou).toBe(true);
  });

  it("🔴 NÃO COMPARA quando os dias mediram sistemas diferentes", () => {
    // É assim que um painel "mostra melhora" no dia em que o laboratório
    // não rodou: o SOFA cai porque dois sistemas sumiram da conta.
    const ontem = calcularSofa(seis);
    const { plaquetas: _pl, ...semPlaq } = seis;
    const hoje = calcularSofa(semPlaq);
    const d = deltaSofa(hoje, ontem);
    expect(d.comparavel).toBe(false);
    expect(d.delta).toBe(null);
    expect(d.porQue).toMatch(/coleta/);
  });

  it("estável diz estável", () => {
    const a = calcularSofa(seis);
    expect(deltaSofa(a, a).porQue).toMatch(/estável/);
  });

  it("falta um dos dias → não comparável", () => {
    expect(deltaSofa(calcularSofa(seis), null).comparavel).toBe(false);
    expect(deltaSofa(null, null).comparavel).toBe(false);
  });
});

describe("registrarSaps3", () => {
  it("aceita escore na faixa e NÃO calcula probabilidade", () => {
    // 🔴 A ausência é a decisão: a equação regional divergia no sinal do
    // intercepto entre as fontes, e esse número é o que compara o
    // hospital com os outros.
    const r = registrarSaps3(58);
    expect(r.escore).toBe(58);
    expect(r.valido).toBe(true);
    expect(r.probabilidadeObito).toBe(null);
    expect(r.porQue).toMatch(/Moreno/);
  });

  it("recusa escore abaixo do offset de 16", () => {
    const r = registrarSaps3(10);
    expect(r.valido).toBe(false);
    expect(r.porQue).toMatch(/offset/);
  });

  it("recusa escore acima do máximo", () => {
    expect(registrarSaps3(SAPS3_MAX + 1).valido).toBe(false);
    expect(registrarSaps3(SAPS3_MIN).valido).toBe(true);
  });

  it("vazio não é zero", () => {
    expect(registrarSaps3("").escore).toBe(null);
    expect(registrarSaps3(null).valido).toBe(false);
  });
});
