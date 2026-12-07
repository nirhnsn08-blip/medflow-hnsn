// ═══════════════════════════════════════════════════════════
// TODO MÓDULO DO CATÁLOGO CHEGA NA TELA — A DIREÇÃO QUE FALTAVA
//
// Já existem três testes cobrando que os registros de acesso concordem:
//
//   · `mapa-tabelas.test.js`  — "todo módulo citado no mapa existe no catálogo"
//   · `seed-perfis.test.js`   — "todo módulo citado no SQL existe no catálogo"
//   · `modulos.test.js`       — "todo módulo cai em um grupo conhecido"
//
// Os três perguntam a MESMA coisa: *o que está citado existe no catálogo?*
// Nenhum pergunta o contrário: *o que está no catálogo foi citado?*
//
// 🔴 E é a segunda direção que pega o defeito caro. Um módulo citado num
// lugar que não existe no catálogo quebra alto e cedo — o grant some, a
// política não compila, alguém nota. Um módulo que existe no catálogo e NÃO
// foi citado em lugar nenhum não quebra: ele simplesmente não aparece, ou
// aparece e vem vazio. É o defeito que se descobre por reclamação.
//
// ⚠️ O CASO QUE ORIGINOU ESTE ARQUIVO (12/2026). A Torre de Comando subiu em
// outubro em quatro fatias, com grant de perfil e item de menu — e NUNCA foi
// leitora de tabela nenhuma. Abria assim mesmo, porque quem recebe
// `executivo` também carrega leitos, bloco, PS, atendimento, farmácia e
// suprimentos, e lia por esses. Dois meses no ar, funcionando de carona.
// O dia em que quebraria era previsível: o primeiro perfil de diretoria com
// a Torre e mais nada.
//
// Nenhum teste podia ter visto isso, porque nenhum olhava nesta direção.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MODULOS } from "./modulos.js";
import { PERFIS_MODELO } from "./modulos.js";
import { MAPA_TABELAS, LEITURA_EXTRA, modulosCitados } from "./mapa-tabelas.js";

const DIR_SQL = path.join(process.cwd(), "supabase");

/**
 * ⚠️ OS GRANTS NÃO MORAM SÓ NO CÓDIGO.
 *
 * `PERFIS_MODELO` é o seed de fábrica. Módulo novo entra por migração
 * AVULSA (`migracao-perfis-*.sql`) e não volta para o seed — é o padrão da
 * casa desde o NSP, porque re-rodar o seed grande recriaria as políticas
 * `for all` que o RLS de leitura desarma.
 *
 * Então quem olha só o catálogo do código conclui que a Torre não é de
 * ninguém. Para responder "este módulo chega em alguém?", é preciso somar
 * as duas fontes — e é isso que este teste faz.
 */
function perfisQueConcedem() {
  const concedidos = new Set();

  for (const p of PERFIS_MODELO)
    for (const [modulo, nivel] of Object.entries(p.grants || {}))
      if (nivel && nivel !== "nenhum") concedidos.add(modulo);

  for (const arquivo of fs.readdirSync(DIR_SQL).filter(f => /^migracao-perfis-.*\.sql$/.test(f))) {
    const sql = fs.readFileSync(path.join(DIR_SQL, arquivo), "utf8");
    // Só as linhas de INSERT de verdade: uma linha comentada com `--` é
    // decisão registrada para o futuro, não permissão concedida hoje.
    for (const linha of sql.split("\n")) {
      if (/^\s*--/.test(linha)) continue;
      for (const [, , modulo] of linha.matchAll(/\('([a-z_]+)',\s*'([a-z_]+)',\s*'(?:leitura|escrita)'\)/g))
        concedidos.add(modulo);
    }
  }
  return concedidos;
}

/** Quem lê alguma tabela, somando o mapa e os leitores extras. */
function leitoresDeAlgumaTabela() {
  const lendo = new Set(modulosCitados());
  for (const alvos of Object.values(LEITURA_EXTRA))
    for (const m of alvos) lendo.add(m);
  return lendo;
}

// ⚠️ A LISTA DE EXCEÇÃO É CURTA DE PROPÓSITO, E CADA NOME TEM MOTIVO.
// Crescer esta lista é o jeito de furar o teste sem parecer que furou —
// então acrescentar um nome aqui exige escrever por que, como estes.
const NAO_LE_TABELA = {
  // Importa planilha e grava; não tem leitura por módulo porque não tem
  // tela que liste nada. O que ele escreve é lido pelo módulo de destino.
  import: "grava, não lê — a leitura é do módulo de destino",
};

describe("🔴 todo módulo do catálogo é concedido a alguém", () => {
  const concedidos = perfisQueConcedem();

  it("o leitor de SQL funcionou (não passou vazio em silêncio)", () => {
    // Sem esta âncora, um erro de regex transformaria o teste inteiro num
    // conjunto vazio — e conjunto vazio passa em tudo.
    expect(concedidos.size).toBeGreaterThan(10);
  });

  for (const m of MODULOS) {
    it(`${m.chave} — algum perfil o concede`, () => {
      expect(
        concedidos.has(m.chave),
        `'${m.chave}' está no catálogo e nenhum perfil o concede: o item some do menu de todo mundo, ` +
        `em silêncio. Acrescente o grant numa migração avulsa (ver migracao-perfis-executivo.sql).`
      ).toBe(true);
    });
  }
});

describe("🔴 todo módulo do catálogo lê alguma tabela", () => {
  const lendo = leitoresDeAlgumaTabela();

  it("o mapa foi lido (não passou vazio em silêncio)", () => {
    expect(lendo.size).toBeGreaterThan(10);
  });

  for (const m of MODULOS.filter(m => !NAO_LE_TABELA[m.chave])) {
    it(`${m.chave} — é leitor de pelo menos uma tabela`, () => {
      expect(
        lendo.has(m.chave),
        `'${m.chave}' está no catálogo e não lê tabela nenhuma. A tela abre e o banco devolve vazio — ` +
        `que não é erro, é 200 com lista vazia. Ou o módulo entra em MAPA_TABELAS/LEITURA_EXTRA, ` +
        `ou entra em NAO_LE_TABELA com o motivo escrito.`
      ).toBe(true);
    });
  }

  it("⚠️ a exceção é justificada, não só listada", () => {
    for (const [chave, motivo] of Object.entries(NAO_LE_TABELA)) {
      expect(MODULOS.some(m => m.chave === chave), `${chave} nem existe no catálogo`).toBe(true);
      expect(motivo.length, `${chave} precisa de um motivo escrito`).toBeGreaterThan(20);
    }
  });

  it("e a isca prova que a busca funciona", () => {
    // Se esta passasse, seria porque `lendo` contém qualquer coisa.
    expect(lendo.has("modulo_que_nao_existe")).toBe(false);
  });
});

describe("🔴 ninguém lê tabela sem estar no catálogo", () => {
  // A direção que os outros testes já cobrem, repetida aqui de propósito:
  // este arquivo é o lugar onde se pergunta se os registros batem, e um
  // leitor fantasma é o espelho exato do módulo invisível.
  it("todo leitor de tabela existe no catálogo de módulos", () => {
    const validos = new Set(MODULOS.map(m => m.chave));
    const fantasmas = [...leitoresDeAlgumaTabela()]
      .filter(m => !validos.has(m) && !m.startsWith("@") && m !== "*");
    expect(fantasmas).toEqual([]);
  });
});

describe("a Torre de Comando, que originou este arquivo", () => {
  it("🔴 lê as nove tabelas que o painel consulta, em nome próprio", () => {
    // Não são "as tabelas que ela poderia precisar": são as que
    // `executivo/dados.js` consulta e que exigem permissão de módulo.
    // `setores` e `farm_medicamentos` ficam de fora — são catálogo aberto.
    const noPainel = [
      "leitos", "leitos_saidas", "ps_atendimentos", "cc_cirurgias",
      "ag_grades", "ag_agendamentos", "sup_itens", "sup_lotes", "farm_lotes",
    ];
    const cegas = noPainel.filter(t => {
      const todos = [...(MAPA_TABELAS[t] || []), ...(LEITURA_EXTRA[t] || [])];
      return !todos.includes("executivo");
    });
    expect(cegas, "a Torre voltaria a ler de carona nestas").toEqual([]);
  });

  it("⚠️ e continua sendo módulo clínico — é o que justifica ler prontuário", () => {
    // Se alguém tirar `clinico: true` do catálogo, o recorte do perfil
    // perde o fundamento e esta leitura vira ampliação sem justificativa.
    const torre = MODULOS.find(m => m.chave === "executivo");
    expect(torre.clinico).toBe(true);
  });
});
