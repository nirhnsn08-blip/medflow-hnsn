// ═══════════════════════════════════════════════════════════
// A REGRA DO GRÁFICO DE TENDÊNCIA DOS SINAIS VITAIS
//
// O que pode mentir no gráfico mora em sinais-grafico.js, e é provado
// aqui: buraco não vira zero, o período recorta no lugar certo, o fundo
// pinta exatamente o que o NEWS pontua, e a hora é a do relógio local.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from "vitest";
import {
  PAINEIS, valorNumerico, janelaDoPeriodo, recortarPeriodo, descricaoDoPeriodo, montarPontos,
  lacunasDoParametro, seriesVisiveis, painelTemDado, faixasDeFundo, faixasNoDominio, dominioY,
  horaLocal, dataHoraCurta, dataHoraCompleta, marcasDoTempo, rotuloDaMarca,
} from "./sinais-grafico.js";
import { pontosNews, nivelDoNews } from "../clinico/prontuario.js";

const AGORA = new Date(2026, 11, 7, 10, 0);           // 07/12 10:00 local
const horasAtras = h => new Date(AGORA.getTime() - h * 3600000).toISOString();
// A linha como o banco devolve (`select=*`): TODAS as colunas, `null` nas não aferidas.
const linha = (over = {}) => ({
  id: 1, pa_sist: null, pa_diast: null, pam: null, fc: null, fr: null, temp: null, spo2: null,
  consciencia: "A", o2_suplementar: false, o2_dispositivo: null, o2_fluxo: null,
  profissional_nome: "Enf. Bia", usuario: "bia", aferido_em: horasAtras(1), criado_em: horasAtras(1), ...over,
});
const painel = id => PAINEIS.find(p => p.id === id);

describe("🔴 aferição sem o parâmetro é buraco — nunca zero", () => {
  it("null, vazio e lixo não viram número; 0 gravado continua 0", () => {
    for (const v of [null, undefined, "", "  ", "abc", NaN]) expect(valorNumerico(v)).toBeNull();
    expect(valorNumerico(0)).toBe(0);
    expect(valorNumerico("37.5")).toBe(37.5);
  });

  it("🔴 a linha do banco com colunas null vira ponto com null, não com 0", () => {
    const [p] = montarPontos([linha({ pa_sist: 120, pa_diast: 80, fc: 88 })]);
    expect(p.fc).toBe(88);
    expect(p.fr).toBeNull();
    expect(p.spo2).toBeNull();
    expect(p.temp).toBeNull();
    expect(p.pam).toBeNull();
  });

  it("🔴 o NEWS do ponto não pontua o que não foi aferido", () => {
    // PA, FC e SpO₂ normais, FR e temperatura em branco: NEWS 0, e não 6.
    const [p] = montarPontos([linha({ pa_sist: 120, fc: 80, spo2: 98 })]);
    expect(p.news).toBe(0);
    expect(p.newsNivel).toBe("normal");
  });

  it("NEWS que não fecha (menos de 3 parâmetros) também é buraco", () => {
    const [p] = montarPontos([linha({ fc: 80, spo2: 98 })]);
    expect(p.news).toBeNull();
  });

  it("os buracos são contados por parâmetro", () => {
    const pontos = montarPontos([linha({ id: 1, fc: 80, aferido_em: horasAtras(3) }), linha({ id: 2, aferido_em: horasAtras(2) }), linha({ id: 3, fc: 90 })]);
    expect(lacunasDoParametro(pontos, "fc")).toEqual({ total: 3, aferidas: 2, faltando: 1 });
    expect(lacunasDoParametro(pontos, "fr")).toEqual({ total: 3, aferidas: 0, faltando: 3 });
    expect(painelTemDado(painel("fc"), pontos)).toBe(true);
    expect(painelTemDado(painel("fr"), pontos)).toBe(false);
  });
});

describe("os pontos", () => {
  it("vão em ordem de tempo, com quem aferiu e o O₂ pela mesma leitura do NEWS", () => {
    const pontos = montarPontos([
      linha({ id: 2, spo2: 94, o2_suplementar: true, o2_dispositivo: "cateter", o2_fluxo: "2", aferido_em: horasAtras(1) }),
      linha({ id: 1, spo2: 97, profissional_nome: null, usuario: "joao", aferido_em: horasAtras(5) }),
    ]);
    expect(pontos.map(p => p.id)).toEqual([1, 2]);
    expect(pontos[0].quem).toBe("joao");
    expect(pontos[1]).toMatchObject({ o2: true, o2Dispositivo: "cateter", o2Fluxo: 2, quem: "Enf. Bia" });
    // A coluna antiga também marca — é a mesma regra que soma os +2.
    expect(montarPontos([linha({ o2_suplementar: null, suporte_o2: true })])[0].o2).toBe(true);
  });

  it("aferição sem data legível fica fora (não há onde pô-la no eixo)", () => {
    expect(montarPontos([linha({ aferido_em: "lixo", criado_em: null })])).toEqual([]);
  });
});

describe("🔴 o período recorta no lugar certo", () => {
  const serie = [
    linha({ id: 1, aferido_em: horasAtras(200) }),
    linha({ id: 2, aferido_em: horasAtras(73) }),
    linha({ id: 3, aferido_em: horasAtras(25) }),
    linha({ id: 4, aferido_em: horasAtras(23) }),
    linha({ id: 5, aferido_em: horasAtras(0.5) }),
  ];
  const ids = (periodo, extra = {}) =>
    recortarPeriodo(serie, janelaDoPeriodo(periodo, { agora: AGORA, serie, ...extra })).map(s => s.id);

  it("24 h, 72 h e 7 dias contam para trás a partir de AGORA", () => {
    expect(ids("24h")).toEqual([4, 5]);
    expect(ids("72h")).toEqual([3, 4, 5]);
    expect(ids("7d")).toEqual([2, 3, 4, 5]);
  });

  it("a borda é inclusiva: a aferição de exatamente 24 h atrás entra", () => {
    const s = [linha({ id: 9, aferido_em: horasAtras(24) })];
    expect(recortarPeriodo(s, janelaDoPeriodo("24h", { agora: AGORA, serie: s })).map(x => x.id)).toEqual([9]);
  });

  it("internação toda começa na admissão — e não perde aferição carimbada antes dela", () => {
    const episodio = { admissao_em: horasAtras(100) };
    expect(ids("internacao", { episodio })).toEqual([1, 2, 3, 4, 5]);
    expect(janelaDoPeriodo("internacao", { agora: AGORA, serie: [], episodio }).inicio).toBe(new Date(horasAtras(100)).getTime());
  });

  it("internação toda sem admissão nem aferição: não há janela (e nada a recortar)", () => {
    const j = janelaDoPeriodo("internacao", { agora: AGORA, serie: [], episodio: {} });
    expect(j).toBeNull();
    expect(recortarPeriodo(serie, j)).toEqual([]);
    expect(descricaoDoPeriodo(j)).toBe("nesta internação");
  });

  it("🔴 aferição 'no futuro' (relógio adiantado) não some — o fim estica até ela", () => {
    const adiantada = linha({ id: 7, aferido_em: new Date(AGORA.getTime() + 2 * 60000).toISOString() });
    const s = [...serie, adiantada];
    const j = janelaDoPeriodo("24h", { agora: AGORA, serie: s });
    expect(j.fim).toBe(AGORA.getTime() + 2 * 60000);
    expect(recortarPeriodo(s, j).map(x => x.id)).toContain(7);
  });

  it("período desconhecido cai no padrão, e a frase diz o período", () => {
    const j = janelaDoPeriodo("xyz", { agora: AGORA, serie });
    expect(j.periodo.id).toBe("72h");
    expect(descricaoDoPeriodo(j)).toBe("nas últimas 72 h");
    expect(descricaoDoPeriodo(janelaDoPeriodo("7d", { agora: AGORA }))).toBe("nos últimos 7 dias");
  });
});

describe("🔴 o fundo pinta exatamente o que o NEWS pontua", () => {
  const grauNoFundo = (chave, v) => faixasDeFundo(chave).find(f => v >= f.de && v < f.ate).grau;

  it("os segmentos cobrem o eixo inteiro, sem vão nem sobreposição", () => {
    for (const chave of ["fr", "spo2", "temp", "pa_sist", "fc"]) {
      const segs = faixasDeFundo(chave);
      expect(segs[0].de).toBe(-Infinity);
      expect(segs[segs.length - 1].ate).toBe(Infinity);
      for (let i = 1; i < segs.length; i++) expect(segs[i].de).toBe(segs[i - 1].ate);
    }
  });

  it("para todo valor inteiro plausível, a cor do fundo = os pontos do escore", () => {
    const faixas = { fr: [0, 60], spo2: [50, 100], pa_sist: [40, 260], fc: [20, 220] };
    for (const [chave, [de, ate]] of Object.entries(faixas)) {
      for (let v = de; v <= ate; v++) expect(grauNoFundo(chave, v), `${chave} ${v}`).toBe(pontosNews(chave, v));
    }
  });

  it("e para a temperatura, décimo a décimo", () => {
    for (let k = 330; k <= 420; k++) {
      const v = k / 10;
      expect(grauNoFundo("temp", v), `temp ${v}`).toBe(pontosNews("temp", v));
    }
  });

  it("o painel do NEWS usa os níveis do escore total", () => {
    for (let total = 0; total <= 20; total++) {
      const f = faixasDeFundo("news").find(s => total >= s.de && total < s.ate);
      expect(f.nivel, `NEWS ${total}`).toBe(nivelDoNews(total));
    }
  });

  it("diastólica e PAM não ganham faixa inventada: o painel da PA pinta pela sistólica", () => {
    expect(painel("pa").faixas).toBe("pa_sist");
    expect(faixasDeFundo("pa_diast")).toEqual([]);
  });

  it("recortado ao domínio, o fundo não tem infinito", () => {
    const segs = faixasNoDominio("fc", [40, 140]);
    expect(segs[0].de).toBe(40);
    expect(segs[segs.length - 1].ate).toBe(140);
    expect(segs.every(f => Number.isFinite(f.de) && Number.isFinite(f.ate))).toBe(true);
  });
});

describe("a escala Y", () => {
  it("todo valor aferido fica dentro do painel", () => {
    const pontos = montarPontos([linha({ fc: 38, aferido_em: horasAtras(2) }), linha({ fc: 172 })]);
    const [min, max] = dominioY(painel("fc"), pontos);
    expect(min).toBeLessThanOrEqual(38);
    expect(max).toBeGreaterThanOrEqual(172);
  });

  it("valor estável não enche o painel (amplitude mínima)", () => {
    const [min, max] = dominioY(painel("fc"), montarPontos([linha({ fc: 80 }), linha({ fc: 81 })]));
    expect(max - min).toBeGreaterThanOrEqual(40);
  });

  it("SpO₂ não passa de 100 no eixo", () => {
    const [min, max] = dominioY(painel("spo2"), montarPontos([linha({ spo2: 99 })]));
    expect(max).toBe(100);
    expect(min).toBeLessThanOrEqual(90);
  });

  it("a PAM só aparece quando alguém a gravou", () => {
    const sem = montarPontos([linha({ pa_sist: 120, pa_diast: 80 })]);
    const com = montarPontos([linha({ pa_sist: 120, pa_diast: 80, pam: 93 })]);
    expect(seriesVisiveis(painel("pa"), sem).map(s => s.chave)).toEqual(["pa_sist", "pa_diast"]);
    expect(seriesVisiveis(painel("pa"), com).map(s => s.chave)).toEqual(["pa_sist", "pa_diast", "pam"]);
  });
});

describe("🔴 o tempo é o do relógio LOCAL (o banco grava UTC)", () => {
  // A suíte roda em America/Sao_Paulo (vite.config.js): 01:30 UTC do dia 7
  // é 22:30 do dia 6 — o caso que cruza a meia-noite.
  it("UTC vira hora e dia locais", () => {
    const t = new Date("2026-12-07T01:30:00Z").getTime();
    expect(horaLocal(t)).toBe("22:30");
    expect(dataHoraCurta(t)).toBe("06/12 22:30");
    expect(dataHoraCompleta(t)).toBe("06/12/2026 22:30");
  });

  it("as marcas do eixo caem em horas redondas locais, no máximo 8 e poucas", () => {
    const fim = AGORA.getTime() + 17 * 60000;            // 10:17
    const { marcas, passo } = marcasDoTempo(fim - 24 * 3600000, fim);
    expect(passo).toBe(3);
    expect(marcas.length).toBeLessThanOrEqual(9);
    for (const m of marcas) {
      const d = new Date(m);
      expect(d.getMinutes()).toBe(0);
      expect(d.getHours() % 3).toBe(0);
    }
  });

  it("de 7 dias para cima, as marcas são meias-noites locais com o dia", () => {
    const { marcas, passo } = marcasDoTempo(AGORA.getTime() - 7 * 24 * 3600000, AGORA.getTime());
    expect(passo).toBeGreaterThanOrEqual(24);
    expect(new Date(marcas[0]).getHours()).toBe(0);
    expect(rotuloDaMarca(marcas[0], passo)).toMatch(/^\d{2}\/\d{2}$/);
  });

  it("a meia-noite diz o dia; as outras horas, só a hora", () => {
    expect(rotuloDaMarca(new Date(2026, 11, 7, 0, 0).getTime(), 3)).toBe("07/12 00h");
    expect(rotuloDaMarca(new Date(2026, 11, 7, 9, 0).getTime(), 3)).toBe("09:00");
  });
});
