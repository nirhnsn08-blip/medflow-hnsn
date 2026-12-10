import { describe, it, expect } from "vitest";
import {
  BUNDLES, POR_CHAVE, SIM, NAO, NA,
  bundlesDoLeito, avaliarBundle, conformidadeDaUnidade,
} from "./bundles.js";

const todos = (chave, v) => Object.fromEntries(POR_CHAVE[chave].itens.map(i => [i.chave, v]));

describe("BUNDLES — o catálogo", () => {
  it("são sete, e cada um tem chave única", () => {
    expect(BUNDLES).toHaveLength(7);
    expect(new Set(BUNDLES.map(b => b.chave)).size).toBe(7);
  });

  it("os três bundles de dispositivo dizem de qual dispositivo dependem", () => {
    expect(POR_CHAVE.pav.exigeDispositivo).toBe("vm");
    expect(POR_CHAVE.cvc.exigeDispositivo).toBe("cvc");
    expect(POR_CHAVE.svd.exigeDispositivo).toBe("svd");
  });

  it("FAST HUG vale para TODO paciente, sem exigir dispositivo", () => {
    expect(POR_CHAVE.fast_hug.exigeDispositivo).toBeUndefined();
    expect(POR_CHAVE.fast_hug.itens).toHaveLength(7);
  });

  it("todo item que admite 'não se aplica' EXPLICA quando", () => {
    // Sem a explicação, "não se aplica" vira a saída fácil de quem está
    // com pressa, e o bundle deixa de medir qualquer coisa.
    for (const b of BUNDLES)
      for (const i of b.itens)
        if (i.podeNaoSeAplicar) expect(i.naoSeAplicaQuando, `${b.chave}.${i.chave}`).toBeTruthy();
  });

  it("todo item tem rótulo que a beira do leito entende", () => {
    for (const b of BUNDLES)
      for (const i of b.itens) expect(i.rotulo.length, `${b.chave}.${i.chave}`).toBeGreaterThan(10);
  });
});

describe("🔴 bundlesDoLeito — o checklist encolhe para o que é daquele leito", () => {
  it("paciente no ventilador, com central e com sonda vê os sete", () => {
    expect(bundlesDoLeito({ vm: true, cvc: true, svd: true })).toHaveLength(7);
  });

  it("paciente extubado, sem central e sem sonda vê quatro", () => {
    // É o que faz a enfermeira fechar dez leitos na passagem de plantão
    // em vez de rolar setenta perguntas.
    const b = bundlesDoLeito({ vm: false, cvc: false, svd: false });
    expect(b.map(x => x.chave)).toEqual(["fast_hug", "mobilizacao", "pele", "delirium"]);
  });

  it("só no ventilador: PAV entra, CVC e ITU não", () => {
    const b = bundlesDoLeito({ vm: true });
    expect(b.map(x => x.chave)).toContain("pav");
    expect(b.map(x => x.chave)).not.toContain("cvc");
  });

  it("dispositivo não registrado não liga o bundle", () => {
    // Dia cego não é dia com ventilador. O bundle de PAV sem saber se há
    // ventilador seria 0% de conformidade inventado.
    expect(bundlesDoLeito({}).map(x => x.chave)).not.toContain("pav");
    expect(bundlesDoLeito({ vm: "true" }).map(x => x.chave)).not.toContain("pav");
  });
});

describe("avaliarBundle", () => {
  it("todos conformes → conforme, 100%", () => {
    const r = avaliarBundle(POR_CHAVE.cvc, todos("cvc", SIM));
    expect(r.conforme).toBe(true);
    expect(r.percentual).toBe(100);
    expect(r.completo).toBe(true);
  });

  it("🔴 TUDO OU NADA: um item não conforme reprova o bundle inteiro", () => {
    // Bundle é pacote: 4 de 5 não dá 80% do benefício. O percentual
    // aparece para orientar, mas `conforme` é booleano.
    const r = avaliarBundle(POR_CHAVE.cvc, { ...todos("cvc", SIM), curativo: NAO });
    expect(r.conforme).toBe(false);
    expect(r.percentual).toBe(80);
    expect(r.naoConformes).toHaveLength(1);
    expect(r.porQue).toMatch(/Curativo/);
  });

  it("🔴 'NÃO SE APLICA' SAI DO DENOMINADOR — não pune o cuidado correto", () => {
    // Paciente em prona não pode ficar com cabeceira a 30°. Contar isso
    // como falha ensina a equipe que preencher direito piora o
    // indicador, que é a maneira mais rápida de matar um checklist.
    const r = avaliarBundle(POR_CHAVE.pav, { ...todos("pav", SIM), cabeceira: NA });
    expect(r.conforme).toBe(true);
    expect(r.percentual).toBe(100);
    expect(r.aplicaveis).toHaveLength(7);
    expect(r.naoSeAplica).toHaveLength(1);
  });

  it("🔴 EM BRANCO NÃO SAI DO DENOMINADOR: é pendência, não dispensa", () => {
    const r = avaliarBundle(POR_CHAVE.cvc, { necessidade: SIM, curativo: SIM });
    expect(r.conforme).toBe(null);
    expect(r.completo).toBe(false);
    expect(r.pendentes).toHaveLength(3);
    expect(r.porQue).toMatch(/Faltam 3/);
  });

  it('"nada reprovou ainda" NÃO é "está conforme"', () => {
    const r = avaliarBundle(POR_CHAVE.cvc, { necessidade: SIM });
    expect(r.conforme).toBe(null);
    expect(r.conforme).not.toBe(true);
  });

  it("'não se aplica' num item que não admite é tratado como pendência", () => {
    // `higiene_oral` não tem `podeNaoSeAplicar`. A tela não deveria
    // oferecer a opção; se oferecer, o motor não aceita a dispensa.
    const r = avaliarBundle(POR_CHAVE.pav, { ...todos("pav", SIM), higiene_oral: NA });
    expect(r.conforme).toBe(null);
    expect(r.completo).toBe(false);
    expect(r.itens.find(i => i.chave === "higiene_oral").invalido).toBe(true);
  });

  it("aponta os 'não' que ficaram SEM MOTIVO", () => {
    // "Não" sem motivo é dado que ninguém usa; com motivo, viram as três
    // causas que resolvem metade dos casos.
    const r = avaliarBundle(POR_CHAVE.cvc, {
      ...todos("cvc", SIM), curativo: NAO, equipos: NAO, equipos_motivo: "aguardando material",
    });
    expect(r.semMotivo.map(i => i.chave)).toEqual(["curativo"]);
  });

  it("marcar TODO O BUNDLE como não aplicável não esvazia o denominador", () => {
    // Nenhum bundle do catálogo pode sair inteiro: cada um tem ao menos
    // um item que SEMPRE se aplica (na mobilização, "avaliar a mobilidade
    // hoje" se aplica até a quem não pode sair do leito). É de propósito
    // — senão "não se aplica" em tudo seria a saída de quem está com
    // pressa, e o bundle deixaria de medir qualquer coisa.
    const r = avaliarBundle(POR_CHAVE.mobilizacao, todos("mobilizacao", NA));
    expect(r.aplicaveis.length).toBeGreaterThan(0);
    expect(r.conforme).toBe(null);
    expect(r.completo).toBe(false);
  });

  it("todo bundle tem ao menos um item que não admite dispensa", () => {
    for (const b of BUNDLES)
      expect(b.itens.some(i => !i.podeNaoSeAplicar), b.chave).toBe(true);
  });

  it("bundle hipotético todo dispensável devolve conforme null e completo", () => {
    // O caminho existe para um bundle futuro cujos itens sejam todos
    // condicionais. Testado com um bundle sintético, porque nenhum do
    // catálogo chega aqui — e o teste acima é o que garante isso.
    const sintetico = {
      chave: "futuro", nome: "Hipotético",
      itens: [{ chave: "a", rotulo: "Item condicional A", podeNaoSeAplicar: true, naoSeAplicaQuando: "sempre" }],
    };
    const r = avaliarBundle(sintetico, { a: NA });
    expect(r.conforme).toBe(null);
    expect(r.completo).toBe(true);
    expect(r.percentual).toBe(null);
    expect(r.porQue).toMatch(/Nenhum item/);
  });

  it("não quebra sem bundle nem sem respostas", () => {
    expect(avaliarBundle(null)).toBe(null);
    expect(avaliarBundle(POR_CHAVE.cvc).conforme).toBe(null);
  });
});

describe("conformidadeDaUnidade", () => {
  const reg = (disp, respostas) => ({ dia_registro: disp, respostas });

  it("conta tudo ou nada por leito-dia", () => {
    const r = conformidadeDaUnidade([
      reg({ cvc: true }, todos("cvc", SIM)),
      reg({ cvc: true }, todos("cvc", SIM)),
      reg({ cvc: true }, { ...todos("cvc", SIM), curativo: NAO }),
      reg({ cvc: true }, { ...todos("cvc", SIM), curativo: NAO }),
    ], "cvc");
    expect(r.leitoDiasAvaliados).toBe(4);
    expect(r.conformes).toBe(2);
    expect(r.percentual).toBe(50);
    expect(r.confiavel).toBe(true);
  });

  it("🔴 LEITO-DIA INCOMPLETO FICA FORA DA CONTA, e é contado à parte", () => {
    // Incluir incompleto como falha puniria quem não preencheu em vez de
    // quem não cumpriu; incluir como sucesso é pior. Fica fora, e o
    // número avisa.
    const r = conformidadeDaUnidade([
      reg({ cvc: true }, todos("cvc", SIM)),
      reg({ cvc: true }, { necessidade: SIM }),
    ], "cvc");
    expect(r.leitoDiasAplicaveis).toBe(2);
    expect(r.leitoDiasAvaliados).toBe(1);
    expect(r.incompletos).toBe(1);
    expect(r.percentual).toBe(100);
    expect(r.confiavel).toBe(false);
    expect(r.porQue).toMatch(/FORA da conta/);
  });

  it("leito sem o dispositivo não entra no denominador", () => {
    const r = conformidadeDaUnidade([
      reg({ cvc: true }, todos("cvc", SIM)),
      reg({ cvc: false }, {}),
      reg({}, {}),
    ], "cvc");
    expect(r.leitoDiasAplicaveis).toBe(1);
  });

  it("🔴 PERÍODO SEM NADA AVALIADO É null, NÃO 0% nem 100%", () => {
    const r = conformidadeDaUnidade([], "cvc");
    expect(r.percentual).toBe(null);
    expect(r.confiavel).toBe(false);
  });

  it("nomeia os itens que mais falham — é o que dá conduta", () => {
    const r = conformidadeDaUnidade([
      reg({ cvc: true }, { ...todos("cvc", SIM), curativo: NAO }),
      reg({ cvc: true }, { ...todos("cvc", SIM), curativo: NAO }),
      reg({ cvc: true }, { ...todos("cvc", SIM), equipos: NAO }),
    ], "cvc");
    expect(r.maioresFalhas[0]).toMatchObject({ chave: "curativo", n: 2 });
    expect(r.maioresFalhas[0].rotulo).toMatch(/Curativo/);
  });

  it("bundle desconhecido devolve null em vez de inventar", () => {
    expect(conformidadeDaUnidade([], "bundle_do_amanha")).toBe(null);
  });
});
