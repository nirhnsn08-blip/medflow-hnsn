import { describe, it, expect } from "vitest";
import {
  MODOS, pesoPredito, volumeCorrentePorKg, pressaoDistensao, complacencia,
  relacaoPF, indiceTobin, CRITERIOS_TRE, elegivelParaTre, lerVentilacao,
} from "./ventilacao.js";

describe("pesoPredito", () => {
  it("homem de 1,80 m", () => {
    // 50 + 0,91 × (180 − 152,4) = 75,1
    expect(pesoPredito(180, "M").valor).toBe(75.1);
  });
  it("mulher de 1,60 m", () => {
    // 45,5 + 0,91 × (160 − 152,4) = 52,4
    expect(pesoPredito(160, "F").valor).toBe(52.4);
  });
  it("aceita o sexo escrito por extenso", () => {
    expect(pesoPredito(180, "masculino").valor).toBe(75.1);
    expect(pesoPredito(160, "feminino").valor).toBe(52.4);
  });
  it("🔴 SEXO NÃO INFORMADO NÃO CAI NUM PADRÃO", () => {
    // 4,5 kg de diferença entre as fórmulas são 27 mL por respiração em
    // 6 mL/kg. O sistema não chuta isso.
    const r = pesoPredito(170, null);
    expect(r.valor).toBe(null);
    expect(r.porQue).toMatch(/27 mL/);
  });
  it("sem altura não há peso predito — e a mensagem diz por quê", () => {
    expect(pesoPredito(null, "M").valor).toBe(null);
    expect(pesoPredito(null, "M").porQue).toMatch(/ALTURA/);
  });
  it("recusa altura implausível", () => {
    expect(pesoPredito(40, "M").valor).toBe(null);
    expect(pesoPredito(300, "M").valor).toBe(null);
  });
});

describe("🔴 volumeCorrentePorKg — o erro de UTI mais caro num sistema", () => {
  it("O MESMO VOLUME É PROTETOR NUM PACIENTE E AGRESSIVO NO OUTRO", () => {
    // 450 mL: 6,0 mL/kg num homem de 1,80 m (protetor) e 8,6 mL/kg numa
    // mulher de 1,55 m (agressivo). Guardar só "450 mL", como o Tasy e o
    // MV fazem, não informa nada.
    const homem = volumeCorrentePorKg(450, 180, "M");
    const mulher = volumeCorrentePorKg(450, 155, "F");
    expect(homem.valor).toBe(6);
    expect(homem.nivel).toBe("verde");
    expect(mulher.valor).toBe(9.4);
    expect(mulher.nivel).toBe("vermelho");
  });

  it("paciente obeso e baixo: peso predito 52 kg, não 120 kg", () => {
    // 1,60 m e 120 kg. Pelo peso REAL, 6 mL/kg seriam 720 mL — mais que o
    // dobro do protetor. O pulmão não engorda.
    const r = volumeCorrentePorKg(720, 160, "F");
    expect(r.pesoPredito).toBe(52.4);
    expect(r.valor).toBe(13.7);
    expect(r.nivel).toBe("vermelho");
    expect(r.sugestao6).toBe(314);
  });

  it("entre 6 e 8 mL/kg é amarelo, não verde", () => {
    const r = volumeCorrentePorKg(530, 180, "M");   // 7,1
    expect(r.nivel).toBe("amarelo");
    expect(r.classificacao).toMatch(/acima da meta/);
  });

  it("sugere o volume da meta protetora, em mL, para quem está no leito", () => {
    const r = volumeCorrentePorKg(600, 180, "M");
    expect(r.sugestao6).toBe(451);
    expect(r.sugestao8).toBe(601);
  });

  it("sem altura NÃO cai no peso real — devolve null com o motivo", () => {
    const r = volumeCorrentePorKg(450, null, "M");
    expect(r.valor).toBe(null);
    expect(r.porQue).toMatch(/Altura/);
  });

  it("sem volume anotado é null, não zero", () => {
    expect(volumeCorrentePorKg(null, 180, "M").valor).toBe(null);
  });
});

describe("pressaoDistensao", () => {
  it("Pplatô menos PEEP, com a meta de 15", () => {
    expect(pressaoDistensao({ pplato: 22, peep: 10, modo: "vcv" }).valor).toBe(12);
    expect(pressaoDistensao({ pplato: 22, peep: 10, modo: "vcv" }).nivel).toBe("verde");
    // 🔴 15 EXATO JÁ É AMARELO, de propósito: a meta é "≤ 15", e quem
    // está exatamente no teto não tem folga para a piora de amanhã.
    const r = pressaoDistensao({ pplato: 25, peep: 10, modo: "vcv" });
    expect(r.valor).toBe(15);
    expect(r.nivel).toBe("amarelo");
  });
  it("acima de 15 é vermelho", () => {
    expect(pressaoDistensao({ pplato: 30, peep: 8, modo: "vcv" }).nivel).toBe("vermelho");
  });
  it("🔴 NÃO SE APLICA em modo espontâneo — e diz isso", () => {
    // Em PSV o Pplatô medido não representa pressão alveolar. Calcular
    // ali daria um número tranquilizador e falso.
    const r = pressaoDistensao({ pplato: 20, peep: 8, modo: "psv" });
    expect(r.valor).toBe(null);
    expect(r.porQue).toMatch(/respira por conta/);
  });
  it("PEEP ausente não vale zero", () => {
    // PEEP zero é uma escolha ventilatória (e ruim na maioria dos casos);
    // PEEP em branco é PEEP em branco.
    const r = pressaoDistensao({ pplato: 25, peep: null, modo: "vcv" });
    expect(r.valor).toBe(null);
    expect(r.porQue).toMatch(/escolha ventilatória/);
  });
  it("PEEP zero DIGITADA é medida, e calcula", () => {
    expect(pressaoDistensao({ pplato: 20, peep: 0, modo: "vcv" }).valor).toBe(20);
  });
});

describe("complacencia", () => {
  it("volume sobre pressão de distensão", () => {
    const r = complacencia({ volume_corrente: 450, pplato: 25, peep: 10 });
    expect(r.valor).toBe(30);
  });
  it("abaixo de 30 mL/cmH₂O é vermelho", () => {
    expect(complacencia({ volume_corrente: 300, pplato: 28, peep: 10 }).nivel).toBe("vermelho");
  });
  it("sem Pplatô não calcula", () => {
    expect(complacencia({ volume_corrente: 450, peep: 10 }).valor).toBe(null);
  });
});

describe("relacaoPF", () => {
  it("classifica a SDRA de Berlim", () => {
    expect(relacaoPF({ pao2: 90, fio2: 1, peep: 10 }).classificacao).toBe("SDRA grave");
    expect(relacaoPF({ pao2: 180, fio2: 1, peep: 10 }).classificacao).toBe("SDRA moderada");
    expect(relacaoPF({ pao2: 280, fio2: 1, peep: 10 }).classificacao).toBe("SDRA leve");
    expect(relacaoPF({ pao2: 400, fio2: 1, peep: 10 }).classificacao).toBe(null);
  });
  it("🔴 NÃO classifica com PEEP abaixo de 5 — pode ser PEEP insuficiente", () => {
    // Chamar de SDRA grave o que é PEEP de 3 troca um ajuste de
    // ventilador por um diagnóstico.
    const r = relacaoPF({ pao2: 90, fio2: 1, peep: 3 });
    expect(r.valor).toBe(90);
    expect(r.classificacao).toBe(null);
    expect(r.porQue).toMatch(/PEEP insuficiente/);
  });
  it("aceita FiO₂ em fração e em porcentagem", () => {
    expect(relacaoPF({ pao2: 100, fio2: 0.5, peep: 5 }).valor).toBe(200);
    expect(relacaoPF({ pao2: 100, fio2: 50, peep: 5 }).valor).toBe(200);
  });
});

describe("indiceTobin", () => {
  it("FR sobre volume corrente em litros", () => {
    const r = indiceTobin({ fr: 20, volume_corrente: 400 });
    expect(r.valor).toBe(50);
    expect(r.favoravel).toBe(true);
  });
  it("acima de 105 é desfavorável", () => {
    const r = indiceTobin({ fr: 35, volume_corrente: 250 });
    expect(r.valor).toBe(140);
    expect(r.favoravel).toBe(false);
    expect(r.nivel).toBe("vermelho");
  });
  it("sem FR ou sem volume não calcula", () => {
    expect(indiceTobin({ fr: 20 }).valor).toBe(null);
    expect(indiceTobin({ volume_corrente: 400 }).valor).toBe(null);
  });
});

describe("elegivelParaTre", () => {
  const todos = v => Object.fromEntries(CRITERIOS_TRE.map(c => [c.chave, v]));

  it("sete critérios atendidos → elegível", () => {
    const r = elegivelParaTre(todos(true));
    expect(r.elegivel).toBe(true);
  });

  it("um critério reprovado → não elegível, e diz qual", () => {
    const r = elegivelParaTre({ ...todos(true), hemodinamica: false });
    expect(r.elegivel).toBe(false);
    expect(r.reprovados).toHaveLength(1);
    expect(r.porQue).toMatch(/Hemodinâmica/);
  });

  it('🔴 "NADA REPROVOU AINDA" NÃO É "ESTÁ ELEGÍVEL"', () => {
    // Critério em branco é critério pendente. `elegivel` vira null, que é
    // um terceiro estado — quem checar `if (elegivel)` não extuba por
    // engano, e quem checar `if (!elegivel)` também não reprova por engano.
    const r = elegivelParaTre({ causa_resolvida: true });
    expect(r.elegivel).toBe(null);
    expect(r.pendentes).toHaveLength(6);
    expect(r.porQue).toMatch(/Nada reprovou ainda/);
  });

  it("reprovação vence pendência: não se extuba enquanto houver um não", () => {
    const r = elegivelParaTre({ hemodinamica: false });
    expect(r.elegivel).toBe(false);
  });

  it("checklist vazio não é elegível", () => {
    expect(elegivelParaTre({}).elegivel).toBe(null);
    expect(elegivelParaTre().elegivel).toBe(null);
  });
});

describe("lerVentilacao", () => {
  it("monta o card do leito com todas as contas de uma vez", () => {
    const r = lerVentilacao(
      { modo: "vcv", volume_corrente: 450, pplato: 25, peep: 10, pao2: 90, fio2: 0.5, fr: 18 },
      { altura_cm: 180, sexo: "M" },
    );
    expect(r.modo.rotulo).toMatch(/VCV/);
    expect(r.vcPorKg.valor).toBe(6);
    expect(r.distensao.valor).toBe(15);
    expect(r.complacencia.valor).toBe(30);
    expect(r.pf.valor).toBe(180);
    expect(r.tobin.valor).toBe(40);
  });

  it("registro vazio não quebra: devolve nulls com motivo", () => {
    const r = lerVentilacao({}, {});
    expect(r.vcPorKg.valor).toBe(null);
    expect(r.distensao.valor).toBe(null);
    expect(r.modo).toBe(null);
  });

  it("MODOS sabe quais são espontâneos e quais controlam volume", () => {
    expect(MODOS.find(m => m.chave === "psv").espontaneo).toBe(true);
    expect(MODOS.find(m => m.chave === "vcv").controlaVolume).toBe(true);
    expect(MODOS.find(m => m.chave === "vni").invasivo).toBe(false);
  });
});
