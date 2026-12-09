import { describe, it, expect } from "vitest";
import {
  GRUPOS, agruparItens, calcularInfusao, textoDaVazao, textoDoTempo,
  conferirGasoterapia, descricaoDaGasoterapia, resumoDoItem, DISPOSITIVOS_O2,
  montarItem, FORMULARIO_VAZIO, padraoDoTipo,
} from "./prescricao-grupos.js";

describe("os grupos da prescrição", () => {
  it("na ordem do Tasy, e sem grupo vazio", () => {
    const g = agruparItens([
      { tipo: "cuidado", descricao: "Decúbito 2/2h" },
      { tipo: "medicamento", descricao: "Dipirona" },
      { tipo: "gasoterapia", descricao: "O₂" },
      { tipo: "solucao", descricao: "SF 0,9%" },
    ]);
    expect(g.map(x => x.titulo)).toEqual(["Soluções e medicamentos", "Gasoterapia", "Cuidados e procedimentos"]);
    expect(g[0].itens.map(x => x.item.descricao)).toEqual(["Dipirona", "SF 0,9%"]);
  });

  it("cada item leva a posição original — é ela que a tela usa para remover", () => {
    const g = agruparItens([{ tipo: "cuidado" }, { tipo: "medicamento" }]);
    expect(g[0].itens[0].indice).toBe(1);
    expect(g[1].itens[0].indice).toBe(0);
  });

  it("🔴 tipo desconhecido vai para 'Outros' — não some da prescrição", () => {
    const g = agruparItens([{ tipo: "hemoderivado", descricao: "Concentrado de hemácias" }]);
    expect(g).toHaveLength(1);
    expect(g[0].titulo).toBe("Outros");
  });

  it("item sem tipo é medicamento (o padrão do banco)", () => {
    expect(agruparItens([{ descricao: "x" }])[0].chave).toBe("solucoes");
  });

  it("os tipos antigos do banco (soro, oxigenoterapia, cuidado_enfermagem) têm grupo", () => {
    const tipos = GRUPOS.flatMap(g => g.tipos);
    for (const t of ["soro", "oxigenoterapia", "cuidado_enfermagem", "dieta", "procedimento"]) expect(tipos).toContain(t);
  });
});

describe("a vazão da solução", () => {
  it("volume e tempo → mL/h e gotas/min (SF 1000 mL em 12 h)", () => {
    const r = calcularInfusao({ volume_ml: 1000, tempo_infusao_min: 720 });
    expect(r).toMatchObject({ erro: null, vazao_ml_h: 83.3, gotas_min: 28, microgotas_min: 83, tempo_infusao_min: 720 });
  });

  it("vazão direta (soro contínuo a 80 mL/h) também vale", () => {
    expect(calcularInfusao({ vazao_ml_h: 80 })).toMatchObject({ erro: null, vazao_ml_h: 80, gotas_min: 27 });
  });

  it("volume e vazão → o tempo sai calculado", () => {
    expect(calcularInfusao({ volume_ml: 500, vazao_ml_h: 125 }).tempo_infusao_min).toBe(240);
  });

  it("🔴 volume, tempo E vazão discordando: recusa — qual dos dois o médico quis?", () => {
    expect(calcularInfusao({ volume_ml: 1000, tempo_infusao_min: 720, vazao_ml_h: 125 }).erro).toMatch(/83\.3 mL\/h.*125 mL\/h/);
  });

  it("concordando (arredondamento), aceita", () => {
    expect(calcularInfusao({ volume_ml: 1000, tempo_infusao_min: 720, vazao_ml_h: 83 }).erro).toBeNull();
  });

  it("sem dado bastante, diz o que falta", () => {
    expect(calcularInfusao({ volume_ml: 500 }).erro).toMatch(/volume e tempo, ou a vazão/);
  });

  it("zero, negativo e texto não passam", () => {
    expect(calcularInfusao({ volume_ml: 0, tempo_infusao_min: 60 }).erro).toMatch(/Volume/);
    expect(calcularInfusao({ volume_ml: 100, tempo_infusao_min: -5 }).erro).toMatch(/Tempo/);
    expect(calcularInfusao({ vazao_ml_h: "abc" }).erro).toMatch(/Vazão/);
  });

  it("🔴 o erro de digitação que vira bomba de infusão: 1000 mL em 10 min", () => {
    expect(calcularInfusao({ volume_ml: 1000, tempo_infusao_min: 10 }).erro).toMatch(/acima do que o banco aceita/);
  });

  it("vazão alta é aviso, não recusa (reposição rápida existe)", () => {
    const r = calcularInfusao({ volume_ml: 500, tempo_infusao_min: 30 });
    expect(r.erro).toBeNull();
    expect(r.avisos[0]).toMatch(/1000 mL\/h é alta/);
  });

  it("os textos", () => {
    expect(textoDaVazao({ vazao_ml_h: 83.3, gotas_min: 28 })).toBe("83,3 mL/h · 28 gotas/min");
    expect(textoDaVazao({ vazao_ml_h: null })).toBeNull();
    expect(textoDoTempo(720)).toBe("12 h");
    expect(textoDoTempo(90)).toBe("1 h 30 min");
    expect(textoDoTempo(30)).toBe("30 min");
  });
});

describe("a gasoterapia", () => {
  it("cateter nasal 2 L/min com alvo: sem erro nem aviso", () => {
    expect(conferirGasoterapia({ o2_dispositivo: "cateter", o2_fluxo_l_min: 2, spo2_alvo: 92 })).toEqual({ erro: null, avisos: [] });
  });

  it("sem dispositivo, ou sem fluxo onde se prescreve fluxo: erro", () => {
    expect(conferirGasoterapia({}).erro).toMatch(/dispositivo/);
    expect(conferirGasoterapia({ o2_dispositivo: "cateter" }).erro).toMatch(/fluxo/);
  });

  it("Venturi, VNI e tubo pedem FiO₂", () => {
    expect(conferirGasoterapia({ o2_dispositivo: "venturi", o2_fluxo_l_min: 8 }).erro).toMatch(/FiO₂/);
    expect(conferirGasoterapia({ o2_dispositivo: "tot", o2_fio2: 40, spo2_alvo: 92 }).erro).toBeNull();
  });

  it("Venturi com FiO₂ que não é válvula: aviso", () => {
    expect(conferirGasoterapia({ o2_dispositivo: "venturi", o2_fio2: 33, spo2_alvo: 92 }).avisos[0]).toMatch(/válvulas/);
  });

  it("as faixas de cada dispositivo avisam", () => {
    expect(conferirGasoterapia({ o2_dispositivo: "cateter", o2_fluxo_l_min: 8, spo2_alvo: 92 }).avisos[0]).toMatch(/6 L\/min/);
    expect(conferirGasoterapia({ o2_dispositivo: "mascara", o2_fluxo_l_min: 3, spo2_alvo: 92 }).avisos[0]).toMatch(/CO₂/);
    expect(conferirGasoterapia({ o2_dispositivo: "reservatorio", o2_fluxo_l_min: 6, spo2_alvo: 92 }).avisos[0]).toMatch(/colabar/);
  });

  it("sem SpO₂ alvo: aviso — não dá para desmamar sem saber até onde", () => {
    expect(conferirGasoterapia({ o2_dispositivo: "cateter", o2_fluxo_l_min: 2 }).avisos[0]).toMatch(/alvo/);
  });

  it("fora do que o banco aceita: erro já na tela", () => {
    expect(conferirGasoterapia({ o2_dispositivo: "cateter", o2_fluxo_l_min: 200 }).erro).toMatch(/80 L\/min/);
    expect(conferirGasoterapia({ o2_dispositivo: "venturi", o2_fio2: 15 }).erro).toMatch(/21%/);
    expect(conferirGasoterapia({ o2_dispositivo: "cateter", o2_fluxo_l_min: 2, spo2_alvo: 60 }).erro).toMatch(/80%/);
  });

  it("🔴 o vocabulário é o mesmo que o banco aceita (pep_pitem_o2_disp_ck)", async () => {
    const fs = await import("node:fs");
    const sql = fs.readFileSync(new URL("../../supabase/migracao-pep-prescricao-grupos.sql", import.meta.url), "utf8");
    const lista = sql.match(/o2_dispositivo in \(([^)]+)\)/)[1].match(/'([a-z]+)'/g).map(s => s.slice(1, -1));
    expect(lista.sort()).toEqual(DISPOSITIVOS_O2.map(([k]) => k).sort());
  });

  it("a descrição", () => {
    expect(descricaoDaGasoterapia({ o2_dispositivo: "cateter" })).toBe("Oxigênio — cateter nasal");
  });
});

describe("a linha do item", () => {
  it("soro", () => {
    expect(resumoDoItem({ tipo: "solucao", volume_ml: 1000, diluicao: "SF 0,9%", via: "EV", tempo_infusao_min: 720,
      velocidade_infusao: "83,3 mL/h · 28 gotas/min", frequencia: "12/12h (2x)" }))
      .toBe("1000 mL · EV · em 12 h · 83,3 mL/h · 28 gotas/min · 12/12h (2x)");
  });

  it("medicamento diluído diz em quê", () => {
    expect(resumoDoItem({ tipo: "medicamento", dose: "1 g", volume_ml: 100, diluicao: "SF 0,9%", via: "EV", tempo_infusao_min: 30, frequencia: "12/12h (2x)" }))
      .toBe("1 g · 100 mL em SF 0,9% · EV · em 30 min · 12/12h (2x)");
  });

  it("oxigênio contínuo", () => {
    expect(resumoDoItem({ tipo: "gasoterapia", o2_fluxo_l_min: 2, spo2_alvo: 92, continuo: true, frequencia: "Contínuo" }))
      .toBe("2 L/min · alvo SpO₂ ≥ 92% · contínuo");
  });

  it("se necessário mostra a condição", () => {
    expect(resumoDoItem({ dose: "1 g", via: "EV", frequencia: "Se necessário (SN)", se_necessario: true, condicao_sos: "se dor" }))
      .toBe("1 g · EV · SN: se dor");
  });

  it("o item antigo continua com a linha de sempre", () => {
    expect(resumoDoItem({ dose: "500 mg", via: "VO", frequencia: "6/6h (4x)" })).toBe("500 mg · VO · 6/6h (4x)");
  });
});


describe("montar o item do formulário", () => {
  const F = x => ({ ...FORMULARIO_VAZIO, ...x });

  it("soro: descrição, diluente, volume, tempo e a vazão calculada", () => {
    const r = montarItem(F({ tipo: "solucao", ...padraoDoTipo("solucao"), diluicao: "SF 0,9%", volume_ml: "1000", tempo_valor: "12", tempo_unidade: "h" }));
    expect(r.erro).toBeNull();
    expect(r.item).toMatchObject({ tipo: "solucao", descricao: "SF 0,9%", diluicao: "SF 0,9%", via: "EV", volume_ml: 1000,
      tempo_infusao_min: 720, vazao_ml_h: 83.3, velocidade_infusao: "83,3 mL/h · 28 gotas/min", frequencia_dia: 2, continuo: false });
  });

  it("soro com aditivo entra na descrição", () => {
    const r = montarItem(F({ tipo: "solucao", diluicao: "SG 5%", aditivos: "KCl 19,1% 10 mL", volume_ml: "500", vazao_ml_h: "42", frequencia: "Contínuo" }));
    expect(r.item).toMatchObject({ descricao: "SG 5% + KCl 19,1% 10 mL", continuo: true, frequencia_dia: null });
  });

  it("soro sem tempo nem vazão não entra", () => {
    expect(montarItem(F({ tipo: "solucao", volume_ml: "1000" })).erro).toMatch(/volume e tempo, ou a vazão/);
  });

  it("antibiótico diluído: a dose E a diluição", () => {
    const r = montarItem(F({ tipo: "medicamento", medicamento_id: "7", dose_valor: "1", dose_unidade: "g", via: "EV", frequencia: "12/12h (2x)",
      diluir: true, diluicao: "SF 0,9%", volume_ml: "100", tempo_valor: "30", tempo_unidade: "min" }), { medById: { 7: { nome: "Ceftriaxona" } } });
    expect(r.item).toMatchObject({ descricao: "Ceftriaxona", medicamento_id: 7, dose: "1 g", diluicao: "SF 0,9%", volume_ml: 100, tempo_infusao_min: 30, vazao_ml_h: 200 });
  });

  it("medicamento sem 'diluir' não leva campo de infusão", () => {
    const r = montarItem(F({ medicamento_id: "7", dose_valor: "500" }), { medById: { 7: { nome: "Dipirona" } } });
    expect(r.item.volume_ml).toBeUndefined();
    expect(r.item.diluicao).toBeUndefined();
  });

  it("🔴 trocar de tipo não arrasta a via nem a frequência do anterior", () => {
    // Gasoterapia → Cuidado deixava "INAL · Contínuo" num cuidado (caminhada de 06/12).
    for (const t of ["medicamento", "dieta", "cuidado", "procedimento"]) {
      expect(padraoDoTipo(t)).toEqual({ via: FORMULARIO_VAZIO.via, frequencia: FORMULARIO_VAZIO.frequencia });
    }
  });

  it("oxigênio: contínuo, inalatório, com o dispositivo", () => {
    const r = montarItem(F({ tipo: "gasoterapia", ...padraoDoTipo("gasoterapia"), o2_dispositivo: "cateter", o2_fluxo_l_min: "2", spo2_alvo: "92" }));
    expect(r.erro).toBeNull();
    expect(r.item).toMatchObject({ tipo: "gasoterapia", descricao: "Oxigênio — cateter nasal", via: "INAL", continuo: true,
      o2_dispositivo: "cateter", o2_fluxo_l_min: 2, spo2_alvo: 92, o2_fio2: null });
  });

  it("🔴 se necessário leva a condição — a coluna que existia sem campo", () => {
    const r = montarItem(F({ medicamento_id: "7", frequencia: "Se necessário (SN)", condicao_sos: "se T ≥ 37,8 °C" }), { medById: { 7: { nome: "Dipirona" } } });
    expect(r.item).toMatchObject({ se_necessario: true, condicao_sos: "se T ≥ 37,8 °C" });
    expect(r.avisos).toEqual([]);
  });

  it("se necessário sem condição: aviso, não recusa", () => {
    const r = montarItem(F({ medicamento_id: "7", frequencia: "Se necessário (SN)" }), { medById: { 7: { nome: "Dipirona" } } });
    expect(r.erro).toBeNull();
    expect(r.avisos[0]).toMatch(/sem condição/);
  });

  it("condição escrita e depois trocada para horário fixo não vai junto", () => {
    const r = montarItem(F({ medicamento_id: "7", frequencia: "6/6h (4x)", condicao_sos: "se dor" }), { medById: { 7: { nome: "Dipirona" } } });
    expect(r.item.condicao_sos).toBeNull();
  });

  it("sem medicamento / sem descrição: diz o que falta", () => {
    expect(montarItem(F({})).erro).toMatch(/medicamento/);
    expect(montarItem(F({ tipo: "cuidado" })).erro).toMatch(/descrição/);
  });
});

describe("o que não está na tela não entra no item", () => {
  it("marcou 'Diluir' e depois trocou a via para VO: sem diluição", () => {
    const r = montarItem({ ...FORMULARIO_VAZIO, medicamento_id: "7", via: "VO", diluir: true, volume_ml: "100", tempo_valor: "30", tempo_unidade: "min" },
      { medById: { 7: { nome: "Dipirona" } } });
    expect(r.erro).toBeNull();
    expect(r.item.volume_ml).toBeUndefined();
  });
});
