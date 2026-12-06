// @vitest-environment node
// ═══════════════════════════════════════════════════════════
// A PRESCRIÇÃO "SEM LIBERAR" — CONTRA UM POSTGRES DE VERDADE
//
// Roda `migracao-pep-prescricao-rascunho.sql` (o arquivo, não uma cópia)
// em PGlite, em cima das tabelas de prescrição como `migracao-pep-fase1.sql`
// as cria, e exercita tudo COMO A APLICAÇÃO RODA: papel `authenticated`,
// RLS forçado, `auth.uid()` trocando de pessoa. A lição do aprazamento
// (aprazamento-cancelar.test.js) vale aqui: prova feita como DONO da tabela
// não passa por RLS e aprova o que no hospital não funciona.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { condicaoDe } from "./gerar-rls.mjs";
import { MAPA_TABELAS } from "../src/acesso/mapa-tabelas.js";

const DIR = path.resolve(__dirname);
const ANA = "00000000-0000-0000-0000-0000000000a1";
const BETO = "00000000-0000-0000-0000-0000000000b2";
let db;

/** Roda como a aplicação roda: papel `authenticated`, como `quem`. */
async function como(quem, sql, params, { edita = true } = {}) {
  await db.exec(`set teste.uid = '${quem}'; set teste.edita = '${edita ? "sim" : "nao"}'; set role authenticated`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}

async function erroDe(fn) {
  try { await fn(); return null; } catch (e) { return String(e.message || e); }
}

/** A definição de uma tabela tirada de `migracao-pep-fase1.sql`, tal qual. */
function tabelaDaFase1(nome) {
  const sql = fs.readFileSync(path.join(DIR, "migracao-pep-fase1.sql"), "utf8");
  const ini = sql.indexOf(`create table if not exists public.${nome} (`);
  expect(ini, `fase1 não cria mais ${nome} do jeito que este teste procura`).toBeGreaterThan(0);
  return sql.slice(ini, sql.indexOf("\n);", ini) + 3);
}

const ITEM = (descricao, extra = {}) => ({ tipo: "medicamento", descricao, dose: "500 mg", dose_valor: 500,
  dose_unidade: "mg", via: "VO", frequencia: "6/6h (4x)", frequencia_dia: 4, se_necessario: false, ...extra });

async function rascunho(quem, { itens = [ITEM("Dipirona"), ITEM("Omeprazol")], base = null, episodio = 1 } = {}) {
  const r = await como(quem,
    `insert into public.pep_prescricao_rascunhos (episodio_id, prontuario, itens, base_prescricao_id)
     values ($1, 'T1', $2::jsonb, $3) returning *`, [episodio, JSON.stringify(itens), base]);
  return r.rows[0];
}

const liberar = (quem, id) => como(quem,
  "select public.pep_liberar_prescricao($1, 'Dra. Ana', 'CRM', '12345') as r", [id]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema auth;
    -- auth.uid() troca de pessoa por configuração de sessão.
    create function auth.uid() returns uuid language sql stable as $u$
      select nullif(current_setting('teste.uid', true), '')::uuid $u$;
    create role authenticated;
    create function public.pode_editar(m text) returns boolean language sql stable as $u$
      select current_setting('teste.edita', true) = 'sim' $u$;

    create table public.pep_episodios (id bigserial primary key);
    create table public.farm_medicamentos (id bigserial primary key);
    insert into public.pep_episodios default values;   -- 1
    insert into public.pep_episodios default values;   -- 2
    ${tabelaDaFase1("pep_prescricoes")};
    ${tabelaDaFase1("pep_prescricao_itens")};
    -- As políticas reais delas usam my_role() e o módulo; aqui ficam
    -- abertas para o teste olhar SÓ a regra do rascunho.
    alter table public.pep_prescricoes enable row level security;
    alter table public.pep_prescricao_itens enable row level security;
    create policy p_sel on public.pep_prescricoes for select to authenticated using (true);
    create policy p_ins on public.pep_prescricoes for insert to authenticated with check (true);
    create policy i_sel on public.pep_prescricao_itens for select to authenticated using (true);
    create policy i_ins on public.pep_prescricao_itens for insert to authenticated with check (true);
    create table public.migracoes_aplicadas (arquivo text primary key);
  `);

  const sql = fs.readFileSync(path.join(DIR, "migracao-pep-prescricao-rascunho.sql"), "utf8");
  const ini = sql.indexOf("create table if not exists public.pep_prescricao_rascunhos");
  const fim = sql.indexOf("insert into public.migracoes_aplicadas");
  expect(ini, "a migração mudou de forma e este teste não a achou").toBeGreaterThan(0);
  await db.exec(sql.slice(ini, fim));
  await db.exec(`
    alter table public.pep_prescricao_rascunhos force row level security;
    grant usage on schema public, auth to authenticated;
    grant all on all tables in schema public to authenticated;
    grant all on all sequences in schema public to authenticated;
  `);
});

afterAll(async () => { await db?.close(); });

beforeEach(async () => {
  await db.exec(`truncate public.pep_prescricao_rascunhos, public.pep_prescricao_itens, public.pep_prescricoes restart identity cascade`);
});

describe("🔴 o rascunho é só de quem escreve", () => {
  it("o banco carimba o dono — a tela não manda user_id", async () => {
    const r = await rascunho(ANA);
    expect(r.user_id).toBe(ANA);
  });

  it("outra pessoa não LÊ, não MUDA e não APAGA", async () => {
    const r = await rascunho(ANA);
    expect((await como(BETO, "select * from public.pep_prescricao_rascunhos")).rows).toHaveLength(0);
    const mudou = await como(BETO, "update public.pep_prescricao_rascunhos set observacao = 'x' where id = $1 returning id", [r.id]);
    expect(mudou.rows).toHaveLength(0);
    const apagou = await como(BETO, "delete from public.pep_prescricao_rascunhos where id = $1 returning id", [r.id]);
    expect(apagou.rows).toHaveLength(0);
    // …e o da Ana continua lá, intacto.
    expect((await como(ANA, "select observacao from public.pep_prescricao_rascunhos")).rows).toEqual([{ observacao: null }]);
  });

  it("outra pessoa não LIBERA o rascunho alheio", async () => {
    const r = await rascunho(ANA);
    expect(await erroDe(() => liberar(BETO, r.id))).toMatch(/Rascunho não encontrado/);
    expect((await db.query("select count(*)::int n from public.pep_prescricoes")).rows[0].n).toBe(0);
  });

  it("não se grava rascunho em nome de outra pessoa", async () => {
    const e = await erroDe(() => como(ANA,
      "insert into public.pep_prescricao_rascunhos (user_id, episodio_id, prontuario) values ($1, 1, 'T1')", [BETO]));
    expect(e).toMatch(/row-level security/);
  });

  it("sem escrita no prontuário, não grava rascunho", async () => {
    const e = await erroDe(() => como(ANA,
      "insert into public.pep_prescricao_rascunhos (episodio_id, prontuario) values (1, 'T1')", [], { edita: false }));
    expect(e).toMatch(/row-level security/);
  });

  it("…mas descarta o próprio, mesmo tendo perdido a escrita", async () => {
    const r = await rascunho(ANA);
    const apagou = await como(ANA, "delete from public.pep_prescricao_rascunhos where id = $1 returning id", [r.id], { edita: false });
    expect(apagou.rows).toHaveLength(1);
  });

  it("um rascunho por pessoa por internação", async () => {
    await rascunho(ANA);
    expect(await erroDe(() => rascunho(ANA))).toMatch(/duplicate key|unique/);
    // a outra pessoa tem o dela, e o mesmo médico tem o de outro paciente
    await rascunho(BETO);
    await rascunho(ANA, { episodio: 2 });
  });

  it("o dono e o paciente não mudam num update", async () => {
    const r = await rascunho(ANA);
    await como(ANA, "update public.pep_prescricao_rascunhos set episodio_id = 2, prontuario = 'T2' where id = $1", [r.id]);
    const depois = (await como(ANA, "select episodio_id, prontuario from public.pep_prescricao_rascunhos")).rows[0];
    expect({ ...depois, episodio_id: Number(depois.episodio_id) }).toEqual({ episodio_id: 1, prontuario: "T1" });
  });
});

describe("liberar", () => {
  it("grava cabeçalho e itens NA ORDEM, e o rascunho some", async () => {
    const r = await rascunho(ANA);
    const res = (await liberar(ANA, r.id)).rows[0].r;
    expect(res.itens).toBe(2);
    const cab = (await db.query("select * from public.pep_prescricoes")).rows;
    expect(cab).toHaveLength(1);
    expect(cab[0]).toMatchObject({ prescritor_nome: "Dra. Ana", conselho: "CRM", registro_conselho: "12345", substitui_id: null });
    expect(cab[0].assinada_em).toBeTruthy();
    const itens = (await db.query("select descricao, ordem, prescricao_id from public.pep_prescricao_itens order by ordem")).rows;
    expect(itens.map(i => [i.descricao, i.ordem])).toEqual([["Dipirona", 0], ["Omeprazol", 1]]);
    expect(String(itens[0].prescricao_id)).toBe(String(res.prescricao_id));
    expect((await db.query("select count(*)::int n from public.pep_prescricao_rascunhos")).rows[0].n).toBe(0);
  });

  it("substitui a vigente em que o rascunho nasceu", async () => {
    const primeiro = await rascunho(ANA);
    const p1 = (await liberar(ANA, primeiro.id)).rows[0].r.prescricao_id;
    const segundo = await rascunho(ANA, { base: p1 });
    const p2 = (await liberar(ANA, segundo.id)).rows[0].r.prescricao_id;
    const nova = (await db.query("select substitui_id from public.pep_prescricoes where id = $1", [p2])).rows[0];
    expect(String(nova.substitui_id)).toBe(String(p1));
  });

  it("🔴 RECUSA se outra prescrição foi liberada enquanto o rascunho estava aberto", async () => {
    const p1 = (await liberar(ANA, (await rascunho(ANA)).id)).rows[0].r.prescricao_id;
    const daAna = await rascunho(ANA, { base: p1 });          // Ana começa em cima de P1
    const doBeto = await rascunho(BETO, { base: p1, itens: [ITEM("Ceftriaxona")] });
    await liberar(BETO, doBeto.id);                            // Beto libera antes
    // Liberar o da Ana agora substituiria a do Beto sem ela tê-la visto.
    expect(await erroDe(() => liberar(ANA, daAna.id))).toMatch(/PRESCRICAO_MUDOU/);
    // …e nada mudou: o rascunho continua, nenhuma prescrição a mais.
    expect((await db.query("select count(*)::int n from public.pep_prescricoes")).rows[0].n).toBe(2);
    expect((await como(ANA, "select id from public.pep_prescricao_rascunhos")).rows).toHaveLength(1);
  });

  it("recusa rascunho que nasceu sem base quando já existe prescrição", async () => {
    await liberar(BETO, (await rascunho(BETO)).id);
    const daAna = await rascunho(ANA);                         // base nula
    expect(await erroDe(() => liberar(ANA, daAna.id))).toMatch(/PRESCRICAO_MUDOU/);
  });

  it("recusa prescrição sem item — ela deixaria o paciente sem prescrição", async () => {
    const r = await rascunho(ANA, { itens: [] });
    expect(await erroDe(() => liberar(ANA, r.id))).toMatch(/sem nenhum item/);
    expect((await db.query("select count(*)::int n from public.pep_prescricoes")).rows[0].n).toBe(0);
  });

  it("🔴 é atômica: item inválido derruba TUDO, sem cabeçalho órfão", async () => {
    const r = await rascunho(ANA, { itens: [ITEM("Dipirona"), ITEM("Erro", { dose_valor: "abc" })] });
    expect(await erroDe(() => liberar(ANA, r.id))).toBeTruthy();
    expect((await db.query("select count(*)::int n from public.pep_prescricoes")).rows[0].n).toBe(0);
    expect((await db.query("select count(*)::int n from public.pep_prescricao_itens")).rows[0].n).toBe(0);
    expect((await como(ANA, "select id from public.pep_prescricao_rascunhos")).rows).toHaveLength(1);
  });

  it("liberar duas vezes não libera em dobro", async () => {
    const r = await rascunho(ANA);
    await liberar(ANA, r.id);
    expect(await erroDe(() => liberar(ANA, r.id))).toMatch(/Rascunho não encontrado/);
    expect((await db.query("select count(*)::int n from public.pep_prescricoes")).rows[0].n).toBe(1);
  });

  it("a marca de 'copiado da anterior' fica no rascunho e não quebra a liberação", async () => {
    const r = await rascunho(ANA, { itens: [ITEM("Dipirona", { copiado: true })] });
    expect((await liberar(ANA, r.id)).rows[0].r.itens).toBe(1);
  });
});

describe("a migração e o RLS gerado dizem a mesma coisa", () => {
  // `migracao-rls-leitura.sql` apaga as políticas de SELECT de cada tabela e
  // recria `<tabela>_leitura` com a condição do mapa. Se a desta migração
  // for IGUAL, rodar uma ou as duas deixa o banco no mesmo estado — e é isso
  // que permite registrar a versão nova do rls-leitura sem rodá-lo inteiro.
  it("mesma condição de leitura", () => {
    const cond = condicaoDe(MAPA_TABELAS.pep_prescricao_rascunhos);
    expect(cond).toBe("user_id = auth.uid()");
    const mig = fs.readFileSync(path.join(DIR, "migracao-pep-prescricao-rascunho.sql"), "utf8");
    expect(mig).toMatch(new RegExp(
      `create policy pep_prescricao_rascunhos_leitura on public\\.pep_prescricao_rascunhos\\s+for select to authenticated\\s+using \\(${cond.replace(/[().]/g, "\\$&")}\\);`));
    const rls = fs.readFileSync(path.join(DIR, "migracao-rls-leitura.sql"), "utf8");
    expect(rls).toContain(`('pep_prescricao_rascunhos', '${cond}')`);
  });

  it("e o rls-leitura não dá escrita por módulo a ela (não há o que somar)", () => {
    const rls = fs.readFileSync(path.join(DIR, "migracao-rls-leitura.sql"), "utf8");
    const escrita = rls.slice(rls.indexOf("_mod_ins"));
    expect(escrita).not.toContain("'pep_prescricao_rascunhos'");
  });
});
