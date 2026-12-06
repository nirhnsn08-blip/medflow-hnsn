// Testes do mapa de risco por leito. Protege a priorização: se um leito grave
// aparecesse embaixo, a enfermagem cuidaria na ordem errada. Aqui se testa a
// redução (última escala por leito), o pior nível e a ordenação.

import { describe, it, expect } from "vitest";
import { ultimaPorProntuarioTipo, piorNivel, montarMapaRisco, RISCO_TIPOS } from "./mapa-risco.js";

const esc = (prontuario, tipo, nivel, aferido_em) => ({ prontuario, tipo, nivel, aferido_em, classificacao: nivel });

describe("ultimaPorProntuarioTipo", () => {
  it("mantém só a primeira (mais recente) de cada prontuário+tipo", () => {
    const m = ultimaPorProntuarioTipo([
      esc("P1", "braden", "laranja", "2026-07-27T10:00Z"),  // mais recente (lista já desc)
      esc("P1", "braden", "vermelho", "2026-07-26T10:00Z"), // antiga — ignorada
      esc("P1", "morse", "amarelo", "2026-07-27T09:00Z"),
    ]);
    expect(m.P1.braden.nivel).toBe("laranja");
    expect(m.P1.morse.nivel).toBe("amarelo");
  });
});

describe("piorNivel", () => {
  it("vermelho vence laranja vence amarelo vence verde", () => {
    expect(piorNivel(["verde", "amarelo", "vermelho"])).toBe("vermelho");
    expect(piorNivel(["verde", "amarelo"])).toBe("amarelo");
    expect(piorNivel([])).toBe(null);
  });
});

describe("montarMapaRisco", () => {
  const leitos = [
    { identificacao: "L1", prontuario: "P1", iniciais: "A.B.", setor: "Clínica" },
    { identificacao: "L2", prontuario: "P2", iniciais: "C.D.", setor: "Clínica" },
  ];
  const escalas = [
    esc("P1", "braden", "amarelo", "2026-07-27T10:00Z"),
    esc("P2", "morse", "laranja", "2026-07-27T10:00Z"),
  ];

  it("ordena do mais grave ao menos grave", () => {
    const linhas = montarMapaRisco(leitos, escalas, []);
    expect(linhas[0].leito).toBe("L2");   // P2 laranja > P1 amarelo
    expect(linhas[1].leito).toBe("L1");
  });

  it("LPP adquirida puxa o leito para vermelho", () => {
    const linhas = montarMapaRisco(leitos, escalas, [{ prontuario: "P1", presente_admissao: false, status: "ativa" }]);
    const p1 = linhas.find(l => l.leito === "L1");
    expect(p1.pior).toBe("vermelho");
    expect(p1.lpp.adquiridas).toBe(1);
    expect(linhas[0].leito).toBe("L1");   // agora L1 é o mais grave
  });

  it("LPP presente na admissão conta, mas como laranja (não adquirida)", () => {
    const linhas = montarMapaRisco([leitos[0]], [], [{ prontuario: "P1", presente_admissao: true, status: "ativa" }]);
    expect(linhas[0].pior).toBe("laranja");
    expect(linhas[0].lpp.adquiridas).toBe(0);
    expect(linhas[0].lpp.total).toBe(1);
  });

  it("leito sem escala nem LPP fica com pior = null", () => {
    const linhas = montarMapaRisco([leitos[0]], [], []);
    expect(linhas[0].pior).toBe(null);
    expect(linhas[0].braden).toBe(null);
  });

  it("🔴 leito sem NENHUMA escala é marcado — não aplicada não é sem risco", () => {
    const [l] = montarMapaRisco([leitos[0]], [], []);
    expect(l.semEscala).toBe(true);
    expect(l.faltam).toEqual(["braden", "morse", "flebite"]);
  });

  it("escala parcial diz quais faltam, e não é 'sem escala'", () => {
    const [l] = montarMapaRisco([leitos[0]], [esc("P1", "braden", "verde", "2026-07-27T10:00Z")], []);
    expect(l.semEscala).toBe(false);
    expect(l.faltam).toEqual(["morse", "flebite"]);
  });

  it("🔴 leito sem escala vem DEPOIS do risco alto conhecido e ANTES do risco baixo conhecido", () => {
    // Antes ia para o fim, abaixo dos verdes: a tela punha quem ninguém
    // avaliou no lugar de quem foi avaliado e está bem.
    const ls = [
      { identificacao: "VERDE", prontuario: "P1" },
      { identificacao: "NADA", prontuario: "P2" },
      { identificacao: "AMARELO", prontuario: "P3" },
      { identificacao: "LARANJA", prontuario: "P4" },
      { identificacao: "VERMELHO", prontuario: "P5" },
    ];
    const linhas = montarMapaRisco(ls, [
      esc("P1", "braden", "verde", "2026-07-27T10:00Z"),
      esc("P3", "morse", "amarelo", "2026-07-27T10:00Z"),
      esc("P4", "morse", "laranja", "2026-07-27T10:00Z"),
      esc("P5", "flebite", "vermelho", "2026-07-27T10:00Z"),
    ], []);
    expect(linhas.map(l => l.leito)).toEqual(["VERMELHO", "LARANJA", "NADA", "AMARELO", "VERDE"]);
  });

  it("LPP sem escala: o nível vem da LPP, mas o leito continua marcado sem escala", () => {
    const [l] = montarMapaRisco([leitos[0]], [], [{ prontuario: "P1", presente_admissao: false }]);
    expect(l.pior).toBe("vermelho");
    expect(l.semEscala).toBe(true);
  });

  it("expõe os tipos de risco esperados", () => {
    expect(RISCO_TIPOS).toEqual(["braden", "morse", "flebite"]);
  });
});
