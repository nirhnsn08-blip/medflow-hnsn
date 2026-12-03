// @vitest-environment node
// ═══════════════════════════════════════════════════════════
// NENHUM HOOK DEPOIS DE UM `return` CONDICIONAL
//
// 🔴 NASCEU DE UM MÓDULO DERRUBADO (03/12/2026). No Pronto-Socorro,
// `useChecagens(...)` era chamado DENTRO do JSX, depois do `return`
// antecipado do Relatório mensal. Ao abrir essa aba o React contava um hook a
// menos e derrubava o PS inteiro: "Rendered fewer hooks than expected".
//
// ⚠️ NENHUM TESTE PEGAVA. `telas.test.jsx` monta cada tela na aba padrão, e
// a varredura de vazio também. O defeito só aparece ao TROCAR de aba — e só
// foi visto numa caminhada que clicou em todas, uma por uma.
//
// O lint não pega porque `eslint-plugin-react-hooks` não está instalado.
// Este teste faz a regra que importa, sem dependência nova: lê cada
// componente com o parser do ESLint e recusa
//   1. hook depois de um `if (…) return` no corpo do componente;
//   2. hook dentro de expressão condicional (`a && useX()`, `a ? useX() : …`).
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as espree from "espree";

const RAIZ = path.resolve(__dirname);

function arquivos(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) arquivos(p, acc);
    else if (/\.jsx$/.test(e.name) && !/\.test\./.test(e.name)) acc.push(p);
  }
  return acc;
}

const ehHook = n => n?.type === "CallExpression" && n.callee?.type === "Identifier" && /^use[A-Z]/.test(n.callee.name);

function visitar(no, fn, pais = []) {
  if (!no || typeof no !== "object") return;
  if (Array.isArray(no)) { for (const x of no) visitar(x, fn, pais); return; }
  if (typeof no.type === "string") fn(no, pais);
  const proximos = typeof no.type === "string" ? [...pais, no] : pais;
  for (const k of Object.keys(no)) {
    if (k === "parent" || k === "loc" || k === "range") continue;
    if (no[k] && typeof no[k] === "object") visitar(no[k], fn, proximos);
  }
}

/** Hooks fora de ordem num texto-fonte. Exportado para o teste provar a regra. */
export function hooksForaDeOrdem(fonte, nomeArquivo = "") {
  const ast = espree.parse(fonte, { ecmaVersion: "latest", sourceType: "module", ecmaFeatures: { jsx: true }, loc: true });
  const achados = [];
  visitar(ast, comp => {
    if (!/Function/.test(comp.type) || comp.body?.type !== "BlockStatement") return;
    const nome = comp.id?.name;
    if (!nome || !/^[A-Z]/.test(nome)) return;           // só componentes

    let primeiroReturn = null;
    for (const st of comp.body.body) {
      if (st.type === "IfStatement" && JSON.stringify(st.consequent).includes('"ReturnStatement"')) {
        primeiroReturn ??= st.loc.start.line;
      }
    }
    visitar(comp.body, (n, pais) => {
      if (!ehHook(n)) return;
      const dentro = pais.slice(pais.indexOf(comp.body) + 1);
      if (dentro.some(p => /Function/.test(p.type))) return;   // hook de outro componente/callback
      const linha = n.loc.start.line;
      const condicional = dentro.some(p => p.type === "ConditionalExpression" || p.type === "LogicalExpression");
      if ((primeiroReturn && linha > primeiroReturn) || condicional) {
        achados.push(`${nomeArquivo}:${linha} ${nome} → ${n.callee.name}` +
          (primeiroReturn && linha > primeiroReturn ? ` (depois do return da linha ${primeiroReturn})` : "") +
          (condicional ? " (dentro de condição)" : ""));
      }
    });
  });
  return achados;
}

describe("🔴 hooks na ordem em todo componente", () => {
  it("nenhum componente chama hook depois de um return condicional", () => {
    const achados = arquivos(RAIZ).flatMap(arq =>
      hooksForaDeOrdem(fs.readFileSync(arq, "utf8"), path.relative(RAIZ, arq).replace(/\\/g, "/")));
    expect(achados,
      `hook fora de ordem — ao trocar de aba o React derruba o módulo:\n  ${achados.join("\n  ")}\n\n` +
      "→ suba o hook para o topo do componente, antes de qualquer `if (…) return`,\n" +
      "  e use o valor no JSX. Ver o PS (useChecagens → checagensPs)."
    ).toEqual([]);
  });

  it("a varredura lê os componentes de verdade", () => {
    expect(arquivos(RAIZ).length).toBeGreaterThan(60);   // 86 em 03/12/2026
  });
});

describe("a regra pega a forma que derrubou o PS", () => {
  it("🔴 hook no JSX depois do return antecipado", () => {
    const fonte = `
      export default function Tela({ aba }) {
        const [x] = useState(0);
        if (aba === "relatorio") return <div>relatório</div>;
        return <div><Faixa dados={useChecagens(x)} /></div>;
      }`;
    expect(hooksForaDeOrdem(fonte)).toHaveLength(1);
  });

  it("hook dentro de condição", () => {
    const fonte = `function Tela({ ok }) { const v = ok && useAlgo(); return <div>{v}</div>; }`;
    expect(hooksForaDeOrdem(fonte)).toHaveLength(1);
  });

  it("hook no topo, antes do return, passa", () => {
    const fonte = `
      function Tela({ aba }) {
        const c = useChecagens(1);
        if (aba === "relatorio") return <div/>;
        return <Faixa dados={c} />;
      }`;
    expect(hooksForaDeOrdem(fonte)).toEqual([]);
  });

  it("hook dentro de callback não conta — é outra função", () => {
    const fonte = `
      function Tela({ aba }) {
        if (aba) return null;
        const f = () => useNada();
        return <div onClick={f} />;
      }`;
    expect(hooksForaDeOrdem(fonte)).toEqual([]);
  });
});
