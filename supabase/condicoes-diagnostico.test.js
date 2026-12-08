// @vitest-environment node
// ═══════════════════════════════════════════════════════════
// DIAGNÓSTICOS — A MIGRAÇÃO CONTRA UM POSTGRES DE VERDADE
//
// Cria `pep_condicoes` com o texto da pep-fase1 (o arquivo, não cópia) e
// roda `migracao-pep-condicoes-diagnostico.sql` por cima.
//
// 🔴 AS PERGUNTAS QUE IMPORTAM:
//   · a segunda mudança do MESMO registro é recusada? Sem isso, dois
//     profissionais resolvendo ao mesmo tempo duplicam o problema na lista;
//   · o vocabulário errado é recusado na linha nova, mas a linha antiga
//     que já estava lá NÃO impede a migração de rodar.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const DIR = path.resolve(__dirname);
let db;

function tabelaDaFase1(nome) {
  const sql = fs.readFileSync(path.join(DIR, "migracao-pep-fase1.sql"), "utf8");
  const ini = sql.indexOf(`create table if not exists public.${nome} (`);
  expect(ini).toBeGreaterThan(0);
  return sql.slice(ini, sql.indexOf("\n);", ini) + 3);
}
/** O corpo da migração: do primeiro comando útil até o registro dela. */
function corpo() {
  const sql = fs.readFileSync(path.join(DIR, "migracao-pep-condicoes-diagnostico.sql"), "utf8");
  // Marcador com a quebra de linha: o cabeçalho (COMO DESFAZER) tem o mesmo comando, comentado.
  const ini = sql.indexOf("alter table public.pep_condicoes\n  add column");
  const fim = sql.indexOf("insert into public.migracoes_aplicadas");
  expect(ini, "a migração mudou de forma e este teste não a achou").toBeGreaterThan(0);
  return sql.slice(ini, fim);
}
async function erroDe(fn) {
  try { await fn(); return null; } catch (e) { return String(e.message || e); }
}
const inserir = (campos) => {
  const k = Object.keys(campos);
  return db.query(
    `insert into public.pep_condicoes (${k.join(",")}) values (${k.map((_, i) => `$${i + 1}`).join(",")}) returning *`,
    Object.values(campos));
};

let legado;
beforeAll(async () => {
  db = new PGlite();
  await db.exec("create table public.pep_episodios (id bigserial primary key); insert into public.pep_episodios default values;");
  await db.exec(tabelaDaFase1("pep_condicoes"));
  // Uma linha de ANTES, com vocabulário que a checagem nova recusaria e CID com ponto.
  legado = (await inserir({ prontuario: "T1", descricao: "HAS", categoria: "cronica", situacao: "controlada", cid: "I10.0" })).rows[0];
  await db.exec(corpo());
});
afterAll(async () => { await db?.close(); });

describe("a migração", () => {
  it("roda sobre linha antiga fora do vocabulário — e não a altera", async () => {
    const r = (await db.query("select * from public.pep_condicoes where id = $1", [legado.id])).rows[0];
    expect(r).toMatchObject({ categoria: "cronica", situacao: "controlada", cid: "I10.0", certeza: null, episodio_id: null });
  });

  it("é idempotente", async () => {
    expect(await erroDe(() => db.exec(corpo()))).toBeNull();
  });

  it("grava diagnóstico com certeza e a internação de origem", async () => {
    const r = (await inserir({ prontuario: "T1", descricao: "Pneumonia", categoria: "diagnostico",
      certeza: "hipotese", cid: "J189", episodio_id: 1 })).rows[0];
    expect(r).toMatchObject({ certeza: "hipotese", episodio_id: 1, situacao: "ativa" });
  });
});

describe("🔴 o banco recusa o impossível na linha nova", () => {
  const casos = [
    ["categoria inventada", { categoria: "doenca" }],
    ["situação inventada", { situacao: "curada" }],
    ["certeza inventada", { certeza: "provavel" }],
    ["CID com ponto (a tela grava sem)", { cid: "J18.9" }],
    ["CID minúsculo", { cid: "j189" }],
    ["texto no lugar do CID", { cid: "PNEUMONIA" }],
  ];
  for (const [nome, campo] of casos) {
    it(nome, async () => {
      const e = await erroDe(() => inserir({ prontuario: "T1", descricao: "x", categoria: "diagnostico", ...campo }));
      expect(e).toMatch(/check constraint/);
    });
  }
});

describe("🔴 uma correção por registro", () => {
  it("a segunda mudança do mesmo registro é recusada", async () => {
    const base = (await inserir({ prontuario: "T2", descricao: "ITU", categoria: "diagnostico", certeza: "hipotese" })).rows[0];
    await inserir({ prontuario: "T2", descricao: "ITU", categoria: "diagnostico", certeza: "confirmado", corrige_id: base.id });
    const e = await erroDe(() => inserir({ prontuario: "T2", descricao: "ITU", categoria: "diagnostico",
      certeza: "hipotese", situacao: "descartada", corrige_id: base.id }));
    expect(e).toMatch(/duplicate key|unique/);
  });

  it("registros sem correção (corrige_id nulo) não colidem entre si", async () => {
    await inserir({ prontuario: "T3", descricao: "DM2", categoria: "comorbidade" });
    expect(await erroDe(() => inserir({ prontuario: "T3", descricao: "DPOC", categoria: "comorbidade" }))).toBeNull();
  });

  it("banco que já tem correção dupla: a migração não falha, e não cria o índice", async () => {
    const outro = new PGlite();
    try {
      await outro.exec("create table public.pep_episodios (id bigserial primary key);");
      await outro.exec(tabelaDaFase1("pep_condicoes"));
      await outro.exec(`insert into public.pep_condicoes (id, prontuario, descricao) values (1, 'T9', 'a');
        insert into public.pep_condicoes (id, prontuario, descricao, corrige_id) values (2, 'T9', 'b', 1), (3, 'T9', 'c', 1);`);
      expect(await erroDe(() => outro.exec(corpo()))).toBeNull();
      const idx = await outro.query("select 1 from pg_class where relname = 'pep_cond_corrige_unico'");
      expect(idx.rows).toHaveLength(0);
    } finally {
      await outro.close();
    }
  });
});
