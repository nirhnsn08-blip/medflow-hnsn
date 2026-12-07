// ═══════════════════════════════════════════════════════════
// O MAPA DE LEITURA NÃO PODE FICAR PARA TRÁS DO BANCO
//
// A política de RLS é o tipo de código que quebra em silêncio nos DOIS
// sentidos: apertada demais, esvazia uma tela em pleno plantão; frouxa
// demais, deixa o CPF do paciente ao alcance de qualquer login. Nenhum dos
// dois aparece como erro na tela — RLS bloqueando leitura devolve 200 com
// lista vazia.
//
// Este teste guarda quatro coisas:
//   1. toda tabela do banco tem classificação de leitura;
//   2. nenhuma tabela com dado de paciente ficou aberta a todo mundo;
//   3. o SQL gerado está em dia com o mapa;
//   4. a migração entra na reconstrução — senão o próximo hospital nasce
//      com o banco aberto, que é justamente o cliente que exige o
//      contrário.
//
// É o mesmo remédio do `seed-perfis.test.js` e do `contrato-banco.test.js`:
// duas fontes descrevendo a mesma verdade divergem, é só questão de tempo.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MAPA_TABELAS, SENSIVEIS, ESCRITA_ABERTA, TODOS, PROPRIO, modulosCitados, LEITURA_EXTRA, leitoresDe } from "./mapa-tabelas.js";
import { MODULOS } from "./modulos.js";
import { tabelasDoBanco, condicaoDe, condicaoDeEscrita, conferir, gerarSql } from "../../supabase/gerar-rls.mjs";

const raiz = process.cwd();
const leia = (...p) => fs.readFileSync(path.join(raiz, ...p), "utf8");

const TABELAS = tabelasDoBanco(leia("supabase", "auditoria-banco.sql"));

it("o parser leu a auditoria (não passou vazio em silêncio)", () => {
  expect(TABELAS.length).toBeGreaterThan(50);
  expect(TABELAS).toContain("pacientes");
});

describe("cobertura", () => {
  it("toda tabela do banco tem classificação de leitura, e o mapa não inventa tabela", () => {
    // A mensagem do erro já diz o que fazer: classificar em mapa-tabelas.js.
    expect(conferir(TABELAS, MAPA_TABELAS)).toEqual([]);
  });

  it("todo módulo citado no mapa existe no catálogo de módulos", () => {
    const validos = new Set(MODULOS.map(m => m.chave));
    expect(modulosCitados().filter(m => !validos.has(m))).toEqual([]);
  });

  it("toda tabela sensível listada existe de fato", () => {
    expect([...SENSIVEIS].filter(t => !TABELAS.includes(t))).toEqual([]);
  });

  it("nenhuma tabela fica com lista vazia (isso não é 'ninguém lê', é engano)", () => {
    const vazias = Object.entries(MAPA_TABELAS).filter(([, alvos]) => !alvos.length);
    expect(vazias.map(([t]) => t)).toEqual([]);
  });
});

describe("o que não pode ficar aberto", () => {
  for (const t of [...SENSIVEIS].sort()) {
    it(`${t} — só os módulos que a tela usa`, () => {
      expect(MAPA_TABELAS[t], `${t} não está no mapa`).toBeDefined();
      expect(MAPA_TABELAS[t], `${t} carrega dado de paciente e não pode ser TODOS`)
        .not.toContain(TODOS);
      expect(condicaoDe(MAPA_TABELAS[t])).not.toBe("true");
    });
  }

  it("a identificação do paciente não vaza para módulo administrativo de apoio", () => {
    // Estoque, compras e o livro de controlados não têm nada a fazer com
    // nome, CPF e endereço — COFEN 754/2024, art. 6º.
    for (const m of ["suprimentos", "controlados", "farmacia", "auditoria"])
      expect(MAPA_TABELAS.pacientes).not.toContain(m);
  });

  it("o prontuário é do módulo do prontuário", () => {
    for (const [t, alvos] of Object.entries(MAPA_TABELAS))
      // As duas exceções são MAIS fechadas, não menos: a trilha de acesso é
      // da auditoria, e a prescrição sem liberar é só de quem a escreve.
      if (t.startsWith("pep_") && t !== "pep_acessos" && t !== "pep_prescricao_rascunhos")
        expect(alvos, t).toEqual(["paciente"]);
  });

  it("a trilha de auditoria não é lida pelo auditado", () => {
    expect(MAPA_TABELAS.auditoria).toEqual(["auditoria"]);
    expect(MAPA_TABELAS.pep_acessos).toEqual(["auditoria"]);
  });

  it("só estas duas usam a regra da própria linha", () => {
    const comProprio = Object.entries(MAPA_TABELAS)
      .filter(([, alvos]) => alvos.includes(PROPRIO)).map(([t]) => t);
    // pep_prescricao_rascunhos: SÓ a própria linha, sem módulo nenhum — o
    // rascunho que ninguém liberou não é prescrição para mais ninguém ler.
    expect(comProprio.sort()).toEqual(["pep_prescricao_rascunhos", "usuarios_permissoes"]);
    expect(MAPA_TABELAS.pep_prescricao_rascunhos).toEqual([PROPRIO]);
  });
});

describe("a condição SQL", () => {
  it("catálogo vira `true`", () => {
    expect(condicaoDe([TODOS])).toBe("true");
  });

  it("um módulo vira uma chamada com o módulo entre aspas escapadas", () => {
    expect(condicaoDe(["ps"])).toBe("public.pode_ver_algum(''ps'')");
  });

  it("vários módulos entram na mesma chamada", () => {
    expect(condicaoDe(["ps", "paciente"])).toBe("public.pode_ver_algum(''ps'', ''paciente'')");
  });

  it("a própria linha entra como OR, sem derrubar o módulo", () => {
    expect(condicaoDe(["users", PROPRIO]))
      .toBe("public.pode_ver_algum(''users'') or user_id = auth.uid()");
  });
});

describe("o SQL gerado", () => {
  const ARQUIVO = "migracao-rls-leitura.sql";
  const gerado = leia("supabase", ARQUIVO);

  it(`${ARQUIVO} está em dia com o mapa (rode: node supabase/gerar-rls.mjs)`, () => {
    expect(gerado.replace(/\r\n/g, "\n")).toBe(gerarSql(TABELAS, MAPA_TABELAS).replace(/\r\n/g, "\n"));
  });

  it("cria as funções de permissão que as políticas usam", () => {
    for (const fn of ["meu_nivel", "pode_ver", "pode_ver_algum"])
      expect(gerado).toContain(`create or replace function public.${fn}(`);
  });

  it("desarma as políticas FOR ALL — senão qualquer adm_silver lê por cima", () => {
    expect(gerado).toContain("where pol.polcmd = '*'");
  });

  it("não cria, não altera e não apaga tabela nenhuma", () => {
    expect(/create\s+table\s+(?!temp)/i.test(gerado.replace(/--[^\n]*/g, ""))).toBe(false);
    expect(/\bdrop\s+table\s+(?!_rls_forall)/i.test(gerado.replace(/--[^\n]*/g, ""))).toBe(false);
    expect(/\bdelete\s+from\b|\btruncate\b/i.test(gerado.replace(/--[^\n]*/g, ""))).toBe(false);
  });

  it("entra na reconstrução — hospital novo não pode nascer com o banco aberto", () => {
    expect(leia("supabase", "gerar-reconstrucao.mjs")).toContain(`"${ARQUIVO}"`);
  });
});

// ═══════════════════════════════════════════════════════════
// ESCRITA POR MÓDULO
//
// Antes, as políticas de escrita olhavam só `my_role()`: quem fosse
// adm_silver — médico, enfermeiro, recepção, quase todo mundo — gravava em
// qualquer tabela com política de escrita, independente do módulo. O menu
// escondia; a API não.
//
// Validados por mutação:
//   • tabela de registro deixando de ser exceção .... derruba a trilha
//   • catálogo ganhando exigência de módulo ......... derruba a configuração
//   • `@proprio` perdendo o acesso à própria linha .. derruba a exceção pessoal
// ═══════════════════════════════════════════════════════════
describe("condicaoDeEscrita", () => {
  it("tabela de um módulo exige escrita naquele módulo", () => {
    expect(condicaoDeEscrita(["ps"], "ps_atendimentos"))
      .toBe("public.pode_editar_algum(''ps'')");
  });

  it("tabela de dois módulos aceita escrita em qualquer um dos dois", () => {
    // `sup_itens` é do almoxarifado e da farmácia; quem tem escrita em um
    // dos dois grava nela.
    expect(condicaoDeEscrita(["suprimentos", "farmacia"], "sup_itens"))
      .toBe("public.pode_editar_algum(''suprimentos'', ''farmacia'')");
  });

  it("🔴 tabela de REGISTRO fica de fora — a trilha não pode parar de gravar", () => {
    // Exigir `pode_editar('auditoria')` faria só o auditor conseguir
    // registrar, ou seja, a trilha pararia de registrar justamente as
    // ações que interessa auditar. E pararia em silêncio.
    for (const t of ESCRITA_ABERTA) {
      expect(condicaoDeEscrita(MAPA_TABELAS[t], t), `${t} deveria ficar de fora`).toBeNull();
    }
    expect(condicaoDeEscrita(["auditoria"], "auditoria")).toBeNull();
    expect(condicaoDeEscrita(["auditoria"], "pep_acessos")).toBeNull();
  });

  it("🔴 catálogo e referência ficam de fora — não pertencem a um módulo", () => {
    expect(condicaoDeEscrita([TODOS], "sigtap_procedimentos")).toBeNull();
    expect(condicaoDeEscrita([TODOS], "setores")).toBeNull();
  });

  it("🔴 com `@proprio`, a pessoa alcança a própria linha mesmo sem o módulo", () => {
    expect(condicaoDeEscrita(["users", PROPRIO], "usuarios_permissoes"))
      .toBe("public.pode_editar_algum(''users'') or user_id = auth.uid()");
  });

  it("só `@proprio`, sem módulo, não ganha exigência — a posse já é a trava", () => {
    expect(condicaoDeEscrita([PROPRIO], "qualquer")).toBeNull();
  });

  it("as duas tabelas de registro estão declaradas, e só elas", () => {
    // Se alguém acrescentar uma tabela aqui sem pensar, este teste obriga a
    // atualizar a lista de propósito — a pergunta certa é: "quem grava é
    // quem administra o módulo, ou qualquer pessoa que trabalha?"
    expect([...ESCRITA_ABERTA].sort()).toEqual(["auditoria", "pep_acessos"]);
  });

  it("toda tabela de ESCRITA_ABERTA existe no mapa", () => {
    for (const t of ESCRITA_ABERTA) expect(MAPA_TABELAS[t], t).toBeTruthy();
  });
});

// ── LEITORES EXTRAS: lê sem ganhar escrita ─────────────────
// A farmácia passou a ler a prescrição da internação em 17/09/2026. O risco
// de fazer isso pelo mapa principal era dar ao auxiliar de farmácia ESCRITA
// em prescrição médica — ver o comentário de LEITURA_EXTRA.
describe("LEITURA_EXTRA", () => {
  it("toda tabela citada existe no mapa, e todo módulo existe no catálogo", () => {
    const chaves = new Set(MODULOS.map(m => m.chave));
    for (const [t, mods] of Object.entries(LEITURA_EXTRA)) {
      expect(MAPA_TABELAS[t], t).toBeTruthy();
      for (const m of mods) expect(chaves.has(m), `${t}: módulo ${m}`).toBe(true);
    }
  });

  it("🔴 a farmácia lê SÓ o que precisa para dispensar — o resto do prontuário continua fechado", () => {
    // ═══════════════════════════════════════════════════════════
    // A LISTA CRESCEU EM 20/10/2026, E A LINHA MUDOU DE LUGAR.
    //
    // Era "a farmácia lê a prescrição e mais nada do prontuário". Virou:
    // a farmácia lê o DADO CLÍNICO que as regras dela consomem, e não lê
    // a IDENTIDADE CIVIL do paciente.
    //
    // O que entrou, e o que cada um aciona:
    //   • `pep_condicoes`     — "sonda" liga a regra de NÃO TRITURAR;
    //   • `pep_administracoes`/`ps_administracoes` — o que de fato foi
    //     dado, que é contra o que a análise compara;
    //   • `ps_atendimentos`   — a dispensação do PS acontece contra o
    //     atendimento, como a da internação contra o episódio.
    //
    // ⚠️ E O QUE CONTINUA FORA: `pep_evolucoes`, `pep_sinais_vitais`,
    // `pep_anamneses` — narrativa que nenhuma regra da farmácia lê — e
    // `pacientes`, que é nome, CPF, CNS, nome da mãe e endereço.
    //
    // 🔴 `pacientes` FICA FORA MESMO CUSTANDO UM ALERTA. A farmácia lê de
    // lá só `data_nascimento`, para a idade que aciona dose pediátrica e
    // Beers — e sem ela essas regras não disparam. O conserto é levar a
    // data para `pep_episodios`, que a farmácia já lê, não abrir a tabela
    // de identificação inteira para buscar um campo.
    // ═══════════════════════════════════════════════════════════
    const daFarmacia = Object.entries(LEITURA_EXTRA).filter(([, m]) => m.includes("farmacia")).map(([t]) => t).sort();
    expect(daFarmacia).toEqual([
      "pep_administracoes", "pep_alergias", "pep_condicoes", "pep_episodios",
      "pep_prescricao_eventos", "pep_prescricao_itens", "pep_prescricoes",
      "ps_administracoes", "ps_atendimentos",
    ]);
    for (const t of ["pep_evolucoes", "pep_sinais_vitais", "pep_anamneses", "pacientes"])
      expect(leitoresDe(t), t).not.toContain("farmacia");
  });

  it("🔴 ler não dá escrita: o SQL gerado não põe a farmácia na escrita do prontuário", () => {
    const sql = gerarSql(TABELAS, MAPA_TABELAS);
    const escrita = sql.slice(sql.indexOf("pode_editar_algum(''"));
    for (const t of ["pep_prescricoes", "pep_prescricao_itens", "pep_prescricao_eventos", "pep_alergias", "pep_episodios"]) {
      const linha = escrita.split("\n").find(l => l.includes(`('${t}',`));
      expect(linha, t).toBeTruthy();
      expect(linha, t).not.toContain("farmacia");
    }
  });

  it("a leitura usa o mapa MAIS o extra, sem repetir módulo", () => {
    expect(leitoresDe("pep_prescricoes")).toEqual(["paciente", "farmacia"]);
    expect(leitoresDe("farm_validacoes")).toEqual(["farmacia", "paciente"]);
    // `executivo` entrou em 12/2026: o card de abastecimento da Torre lê
    // saldo e validade de lote. Ver o bloco da Torre em LEITURA_EXTRA.
    expect(leitoresDe("farm_lotes")).toEqual(["farmacia", "suprimentos", "ps", "executivo"]);
    expect(leitoresDe("x", { x: ["a"] }, { x: ["a", "b"] })).toEqual(["a", "b"]);
  });

  it("a migração da farmácia do hospital não concede MAIS que o mapa", () => {
    // 🔴 ERA `EXATAMENTE`, E ESTAVA ERRADO POR UM MOTIVO SUTIL (20/10/2026).
    //
    // Esta migração está CONGELADA (rodou, tem hash registrado). O mapa, não:
    // ele cresce quando uma tela nova precisa ler. Exigir igualdade fazia a
    // suíte quebrar a cada ampliação legítima — e a leitura de `pep_episodios`
    // cresceu agora, para o Giro de Leitos.
    //
    // Quem decide o estado final é `migracao-rls-leitura.sql`, que roda por
    // ÚLTIMO na ordem e reescreve a política de SELECT de todas as tabelas.
    // A migração antiga é um estado intermediário.
    //
    // ⚠️ O QUE AINDA IMPORTA, E É O QUE ESTE TESTE GUARDA: ela não pode
    // conceder a NINGUÉM que o mapa não conceda. Grant velho mais largo que
    // o mapa sobreviveria no intervalo entre as duas migrações — e num banco
    // novo esse intervalo é a reconstrução inteira.
    const mig = leia("supabase", "migracao-farmacia-hospital.sql");
    const pares = [...mig.matchAll(/\('(pep_[a-z_]+)',\s*'([^\n]+)'\)/g)].map(m => [m[1], m[2]]);
    expect(pares.length).toBe(5);
    for (const [t, cond] of pares) {
      const doMapa = leitoresDe(t);
      const naMigracao = [...cond.matchAll(/''([a-z_]+)''/g)].map(m => m[1]);
      const demais = naMigracao.filter(m => !doMapa.includes(m));
      expect(demais, `${t}: a migração concede a quem o mapa não concede`).toEqual([]);
    }
    const naValidacao = [...condicaoDe(leitoresDe("farm_validacoes")).matchAll(/''([a-z_]+)''/g)].map(m => m[1]);
    for (const m of naValidacao) expect(mig, `farm_validacoes: ${m}`).toContain(m);
  });
});

// ═══════════════════════════════════════════════════════════
// 🔴 QUEM OPERA O BLOCO PRECISA LER O CADASTRO DO PACIENTE
//
// O item 1 do Sign In é "Paciente confirmou identidade" (Meta 1 da OMS), e
// desde 09/10/2026 o mapa cirúrgico confere as iniciais da cirurgia contra
// `pacientes` — justamente porque `cc_cirurgias.iniciais` era texto livre e
// o cartão mostrava o que alguém digitou.
//
// A conferência depende de uma permissão que NÃO está no módulo `bloco`:
// `pacientes` é lido por atendimento / ambulatorio / ps / paciente. Hoje
// todo perfil com Bloco tem um desses, por coincidência de como os perfis
// foram montados. Um perfil novo de centro cirúrgico ("circulante", só com
// `bloco`) desligaria a conferência EM SILÊNCIO: a RLS devolve lista vazia,
// o cartão diria "não conferi" em cada cirurgia, e fadiga de alarme é como
// esse tipo de aviso morre.
//
// Daí a catraca: ou o perfil enxerga o cadastro, ou o mapa entra em
// LEITURA_EXTRA para `pacientes`. Decisão consciente, não descoberta no
// centro cirúrgico.
// ═══════════════════════════════════════════════════════════
describe("🔴 perfil com Bloco Cirúrgico consegue conferir a identidade do paciente", () => {
  it("todo perfil com `bloco` lê `pacientes`", async () => {
    const { PERFIS_MODELO } = await import("./modulos.js");
    const perfis = Array.isArray(PERFIS_MODELO) ? PERFIS_MODELO : Object.values(PERFIS_MODELO);
    const leem = leitoresDe("pacientes");
    const comBloco = perfis.filter(p => p.grants?.bloco && p.grants.bloco !== "nenhum");
    expect(comBloco.length).toBeGreaterThan(0);
    const cegos = comBloco
      .filter(p => !leem.some(m => p.grants?.[m] && p.grants[m] !== "nenhum"))
      .map(p => p.chave);
    expect(cegos).toEqual([]);
  });
});
