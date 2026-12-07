// @vitest-environment node
// ═══════════════════════════════════════════════════════════
// PRESCRIÇÃO EM GRUPOS — CONTRA UM POSTGRES DE VERDADE
//
// Roda `migracao-pep-prescricao-rascunho.sql` e, por cima,
// `migracao-pep-prescricao-grupos.sql` (os arquivos, não cópias), como a
// aplicação roda: papel `authenticated`, RLS forçado no rascunho.
//
// 🔴 A PERGUNTA QUE IMPORTA: o soro montado no rascunho chega INTEIRO à
// prescrição liberada? A função de liberação lista as colunas à mão —
// coluna nova que não entra na lista some sem erro.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const DIR = path.resolve(__dirname);
const ANA = "00000000-0000-0000-0000-0000000000a1";
let db;

async function como(quem, sql, params) {
  await db.exec(`set teste.uid = '${quem}'; set teste.edita = 'sim'; set role authenticated`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role"); }
}
async function erroDe(fn) {
  try { await fn(); return null; } catch (e) { return String(e.message || e); }
}
function tabelaDaFase1(nome) {
  const sql = fs.readFileSync(path.join(DIR, "migracao-pep-fase1.sql"), "utf8");
  const ini = sql.indexOf(`create table if not exists public.${nome} (`);
  expect(ini).toBeGreaterThan(0);
  return sql.slice(ini, sql.indexOf("\n);", ini) + 3);
}
/** O corpo de uma migração: do primeiro comando útil até o registro dela. */
function corpo(arquivo, inicio) {
  const sql = fs.readFileSync(path.join(DIR, arquivo), "utf8");
  const ini = sql.indexOf(inicio);
  const fim = sql.indexOf("insert into public.migracoes_aplicadas");
  expect(ini, `${arquivo} mudou de forma e este teste não a achou`).toBeGreaterThan(0);
  return sql.slice(ini, fim);
}
// Marcador com a quebra de linha: o cabeçalho (COMO DESFAZER) tem o mesmo comando, comentado.
const GRUPOS = () => corpo("migracao-pep-prescricao-grupos.sql", "alter table public.pep_prescricao_itens\n  add column");

const SORO = {
  tipo: "solucao", descricao: "Soro fisiológico 0,9%", via: "EV", diluicao: "SF 0,9%",
  volume_ml: 1000, tempo_infusao_min: 720, vazao_ml_h: 83.3, velocidade_infusao: "83 mL/h · 28 gotas/min",
  frequencia: "12/12h (2x)", frequencia_dia: 2, se_necessario: false,
};
const O2 = {
  tipo: "gasoterapia", descricao: "Oxigênio por cateter nasal", via: "INAL", frequencia: "Contínuo",
  continuo: true, o2_dispositivo: "cateter", o2_fluxo_l_min: 2, spo2_alvo: 92, se_necessario: false,
};
const DIPIRONA_SOS = {
  tipo: "medicamento", descricao: "Dipirona 1 g", dose: "1 g", via: "EV", frequencia: "Se necessário (SN)",
  se_necessario: true, condicao_sos: "se T ≥ 37,8 °C ou dor",
};

async function rascunho(itens) {
  const r = await como(ANA,
    `insert into public.pep_prescricao_rascunhos (episodio_id, prontuario, itens) values (1, 'T1', $1::jsonb) returning *`,
    [JSON.stringify(itens)]);
  return r.rows[0];
}
const liberar = id => como(ANA, "select public.pep_liberar_prescricao($1, 'Dra. Ana', 'CRM', '12345') as r", [id]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $u$
      select nullif(current_setting('teste.uid', true), '')::uuid $u$;
    create role authenticated;
    create function public.pode_editar(m text) returns boolean language sql stable as $u$
      select current_setting('teste.edita', true) = 'sim' $u$;
    create table public.pep_episodios (id bigserial primary key);
    create table public.farm_medicamentos (id bigserial primary key);
    insert into public.pep_episodios default values;
    ${tabelaDaFase1("pep_prescricoes")};
    ${tabelaDaFase1("pep_prescricao_itens")};
    alter table public.pep_prescricoes enable row level security;
    alter table public.pep_prescricao_itens enable row level security;
    create policy p_sel on public.pep_prescricoes for select to authenticated using (true);
    create policy p_ins on public.pep_prescricoes for insert to authenticated with check (true);
    create policy i_sel on public.pep_prescricao_itens for select to authenticated using (true);
    create policy i_ins on public.pep_prescricao_itens for insert to authenticated with check (true);
    create table public.migracoes_aplicadas (arquivo text primary key);
  `);
  await db.exec(corpo("migracao-pep-prescricao-rascunho.sql", "create table if not exists public.pep_prescricao_rascunhos"));
  await db.exec(GRUPOS());
  await db.exec(`
    alter table public.pep_prescricao_rascunhos force row level security;
    grant usage on schema public, auth to authenticated;
    grant all on all tables in schema public to authenticated;
    grant all on all sequences in schema public to authenticated;
  `);
});

afterAll(async () => { await db?.close(); });

beforeEach(async () => {
  await db.exec("truncate public.pep_prescricao_rascunhos, public.pep_prescricao_itens, public.pep_prescricoes restart identity cascade");
});

describe("🔴 o que foi montado no rascunho chega à prescrição liberada", () => {
  it("o soro sai com diluente, volume, tempo e vazão", async () => {
    const r = await rascunho([SORO]);
    await liberar(r.id);
    const [i] = (await como(ANA, "select * from public.pep_prescricao_itens")).rows;
    expect(i).toMatchObject({ tipo: "solucao", diluicao: "SF 0,9%", velocidade_infusao: "83 mL/h · 28 gotas/min", continuo: false });
    expect(Number(i.volume_ml)).toBe(1000);
    expect(Number(i.tempo_infusao_min)).toBe(720);
    expect(Number(i.vazao_ml_h)).toBe(83.3);
  });

  it("o oxigênio sai com dispositivo, fluxo, alvo e contínuo", async () => {
    const r = await rascunho([O2]);
    await liberar(r.id);
    const [i] = (await como(ANA, "select * from public.pep_prescricao_itens")).rows;
    expect(i).toMatchObject({ tipo: "gasoterapia", o2_dispositivo: "cateter", continuo: true });
    expect(Number(i.o2_fluxo_l_min)).toBe(2);
    expect(Number(i.spo2_alvo)).toBe(92);
  });

  it("a condição do 'se necessário' também chega", async () => {
    const r = await rascunho([DIPIRONA_SOS]);
    await liberar(r.id);
    const [i] = (await como(ANA, "select * from public.pep_prescricao_itens")).rows;
    expect(i.condicao_sos).toBe("se T ≥ 37,8 °C ou dor");
  });

  it("rascunho antigo, sem as chaves novas, libera como antes (contínuo = falso)", async () => {
    const r = await rascunho([{ tipo: "medicamento", descricao: "Omeprazol", via: "VO", frequencia: "1x/dia", frequencia_dia: 1 }]);
    await liberar(r.id);
    const [i] = (await como(ANA, "select * from public.pep_prescricao_itens")).rows;
    expect(i.continuo).toBe(false);
    expect(i.volume_ml).toBeNull();
    expect(i.o2_dispositivo).toBeNull();
  });
});

describe("o banco recusa o impossível — e a liberação inteira volta", () => {
  for (const [nome, item] of [
    ["vazão de 5000 mL/h", { ...SORO, vazao_ml_h: 5000 }],
    ["volume zero", { ...SORO, volume_ml: 0 }],
    ["FiO₂ de 15%", { ...O2, o2_dispositivo: "venturi", o2_fio2: 15 }],
    ["fluxo de 200 L/min", { ...O2, o2_fluxo_l_min: 200 }],
    ["dispositivo que não existe", { ...O2, o2_dispositivo: "canudinho" }],
  ]) {
    it(nome, async () => {
      const r = await rascunho([{ ...SORO, descricao: "item bom" }, item]);
      expect(await erroDe(() => liberar(r.id))).toMatch(/check constraint|viola/i);
      // Nada pela metade: nem prescrição, nem o item bom, e o rascunho fica.
      expect((await como(ANA, "select count(*)::int n from public.pep_prescricoes")).rows[0].n).toBe(0);
      expect((await como(ANA, "select count(*)::int n from public.pep_prescricao_itens")).rows[0].n).toBe(0);
      expect((await como(ANA, "select count(*)::int n from public.pep_prescricao_rascunhos")).rows[0].n).toBe(1);
    });
  }
});

describe("a migração", () => {
  it("roda duas vezes sem erro (idempotente)", async () => {
    expect(await erroDe(() => db.exec(GRUPOS()))).toBeNull();
  });

  it("🔴 a liberação continua recusando por cima de prescrição que mudou", async () => {
    // A função foi RECRIADA aqui; a recusa da migração anterior tem de ter vindo junto.
    const r1 = await rascunho([SORO]);
    await liberar(r1.id);
    const r2 = await rascunho([O2]);   // nasceu com base = null, mas já há vigente
    expect(await erroDe(() => liberar(r2.id))).toMatch(/PRESCRICAO_MUDOU/);
  });
});
