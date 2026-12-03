// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════
// A ABA DE EXAMES NÃO TRAVA EM "CARREGANDO"
//
// 🔴 ESTE TESTE NASCEU DE UM DEFEITO ACHADO ANDANDO NO DEMO (14/10/2026),
// não por teste — e a razão de nenhum teste pegar é o próprio assunto.
//
// A aba guarda `naTela` (um `useRef`) para não chamar `setState` depois de
// desmontar — a guarda que deixou a `main` vermelha no PR #277. Ela foi
// copiada de `BlocoPage.jsx`, mas SEM a linha que a religa na montagem:
//
//     useEffect(() => () => { naTela.current = false; }, []);   ← faltava o true
//
// O React 18 em StrictMode (ligado em `main.jsx`) monta → DESMONTA → monta
// de novo em desenvolvimento. A limpeza da falsa desmontagem põe o ref em
// `false`; nada o repõe; `recarregar` passa a sair antes do
// `setCarregou(true)`. A aba trava em "Carregando exames…" PARA SEMPRE —
// sem erro, sem console, sem requisição de rede. Só um texto cinza.
//
// ⚠️ POR QUE A SUÍTE INTEIRA PASSOU VERDE: `render()` monta UMA vez. O
// defeito só existe no segundo ciclo de montagem, que é exatamente o que o
// StrictMode faz e o que o teste comum não faz.
//
// Então o teste abaixo monta, desmonta e monta de novo, de propósito.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, afterEach, vi } from "vitest";
import React, { StrictMode } from "react";
import { render, cleanup, screen, waitFor } from "@testing-library/react";
import { AbaExames } from "./AbaExames.jsx";

afterEach(cleanup);

const PACIENTE = { id: 7, iniciais: "I.A.", prontuario: "T9016" };
const USER = { name: "Ana Souza" };

/** Um `sb` que responde como o banco do hospital responderia. */
function bancoCom({ pedidos = [], itens = [], resultados = [], catalogo = [], analitos = [] } = {}) {
  const chamadas = [];
  const sb = async (caminho) => {
    chamadas.push(caminho);
    if (caminho.startsWith("sadt_pedidos")) return pedidos;
    if (caminho.startsWith("sadt_itens")) return itens;
    if (caminho.startsWith("sadt_resultados")) return resultados;
    if (caminho.startsWith("sadt_catalogo")) return catalogo;
    if (caminho.startsWith("sadt_analitos")) return analitos;
    return [];
  };
  sb.chamadas = chamadas;
  return sb;
}

const UM_EXAME = {
  pedidos: [{ id: 10, criado_em: "2026-10-13T08:00:00.000Z", prioridade: "rotina", ps_atendimento_id: 7 }],
  itens: [{ id: 1, pedido_id: 10, descricao: "Hemograma completo", categoria: "laboratorial", status: "solicitado" }],
};

describe("🔴 a aba sai do 'Carregando' mesmo montando duas vezes", () => {
  it("monta uma vez e mostra o exame", async () => {
    render(<AbaExames sb={bancoCom(UM_EXAME)} paciente={PACIENTE} currentUser={USER} />);
    await waitFor(() => expect(screen.getByText(/Hemograma completo/)).toBeTruthy());
    expect(screen.queryByText(/Carregando exames/)).toBeNull();
  });

  it("🔴 em StrictMode — monta, desmonta e monta de novo — também sai", async () => {
    // É o ciclo que o React 18 faz em desenvolvimento, e era onde a aba
    // ficava presa: a guarda `naTela` ia para `false` na falsa desmontagem
    // e ninguém a repunha.
    render(
      <StrictMode>
        <AbaExames sb={bancoCom(UM_EXAME)} paciente={PACIENTE} currentUser={USER} />
      </StrictMode>
    );
    await waitFor(() => expect(screen.getByText(/Hemograma completo/)).toBeTruthy(), { timeout: 3000 });
    expect(screen.queryByText(/Carregando exames/)).toBeNull();
  });

  it("🔴 e remontar de verdade (fechar e reabrir o modal) também sai", async () => {
    // O mesmo ref, o mesmo caminho: quem fecha o painel do atendimento e
    // abre outra vez cai na segunda montagem.
    const sb = bancoCom(UM_EXAME);
    const { unmount } = render(<AbaExames sb={sb} paciente={PACIENTE} currentUser={USER} />);
    await waitFor(() => expect(screen.getByText(/Hemograma completo/)).toBeTruthy());
    unmount();
    cleanup();

    render(<AbaExames sb={sb} paciente={PACIENTE} currentUser={USER} />);
    await waitFor(() => expect(screen.getByText(/Hemograma completo/)).toBeTruthy());
    expect(screen.queryByText(/Carregando exames/)).toBeNull();
  });

  it("paciente sem exame nenhum sai do 'Carregando' e diz que não há", async () => {
    render(<AbaExames sb={bancoCom()} paciente={PACIENTE} currentUser={USER} />);
    await waitFor(() => expect(screen.getByText(/Nenhum exame solicitado/)).toBeTruthy());
  });

  it("🔴 leitura que FALHOU também sai do 'Carregando', e avisa", async () => {
    // Travar em "Carregando" é a pior resposta para uma falha: não diz nada
    // e parece que ainda vai chegar.
    const morto = async () => null;
    render(<AbaExames sb={morto} paciente={PACIENTE} currentUser={USER} />);
    await waitFor(() => expect(screen.queryByText(/Carregando exames/)).toBeNull());
    expect(screen.getByText(/INCOMPLETA/)).toBeTruthy();
  });

  it("sem banco nenhum não fica girando", async () => {
    render(<AbaExames sb={null} paciente={PACIENTE} currentUser={USER} />);
    await waitFor(() => expect(screen.queryByText(/Carregando exames/)).toBeNull());
  });
});

// ── O CRACHÁ DA ABA ─────────────────────────────────────────
describe("🔴 a aba não apaga a contagem que o modal já tinha", () => {
  it("relata o número que leu", async () => {
    const contou = vi.fn();
    render(<AbaExames sb={bancoCom(UM_EXAME)} paciente={PACIENTE} currentUser={USER} onContou={contou} />);
    await waitFor(() => expect(contou).toHaveBeenCalledWith(1));
  });

  it("🔴 NUNCA relata null — era isso que apagava o (1) do botão", async () => {
    // O modal conta antes de a aba existir, porque é pelo número no botão
    // que o médico descobre que há exame esperando. A aba mandando `null`
    // enquanto carrega fazia o (1) sumir no clique; e se a leitura dela
    // falhasse, apagava de vez uma contagem que o modal leu com sucesso.
    const contou = vi.fn();
    const morto = async () => null;
    render(<AbaExames sb={morto} paciente={PACIENTE} currentUser={USER} onContou={contou} />);
    await waitFor(() => expect(screen.queryByText(/Carregando exames/)).toBeNull());
    expect(contou).not.toHaveBeenCalledWith(null);
    expect(contou).not.toHaveBeenCalled();
  });

  it("zero exames relata zero — aí é afirmação apurada", async () => {
    const contou = vi.fn();
    render(<AbaExames sb={bancoCom()} paciente={PACIENTE} currentUser={USER} onContou={contou} />);
    await waitFor(() => expect(contou).toHaveBeenCalledWith(0));
  });
});

// ═══════════════════════════════════════════════════════════
// 🔴 O SELO DE ALTERAÇÃO APARECE — e só quando acusa
//
// A impressão digital só serve se alguma tela a mostrar. Este bloco é o
// quinto elo da corrente que a caminhada de hoje ensinou: coluna, campo,
// escrita, leitura — e TELA. Sem ele o módulo existe, os testes passam, e
// nenhum ser humano é avisado de nada.
// ═══════════════════════════════════════════════════════════
describe("🔴 laudo alterado acusa na tela", () => {
  const COM_RESULTADO = {
    pedidos: [{ id: 10, criado_em: "2026-10-13T08:00:00.000Z", prioridade: "rotina", ps_atendimento_id: 7 }],
    itens: [{ id: 1, pedido_id: 10, descricao: "Potássio", categoria: "laboratorial", status: "resultado_disponivel" }],
  };
  const laudo = extra => ({
    id: 100, item_id: 1, analito_id: 2, nome: "Potássio", valor_num: 7.2,
    unidade: "mEq/L", referencia: "3.5 a 5.1", anormal: true, critico: true,
    criado_em: "2026-10-13T09:00:00.000Z", hash_formato: "1", ...extra,
  });

  it("🔴 hash que não bate mostra ALTERADO", async () => {
    render(<AbaExames sb={bancoCom({ ...COM_RESULTADO, resultados: [laudo({ conteudo_hash: "naobate" })] })}
      paciente={PACIENTE} currentUser={USER} />);
    await waitFor(() => expect(screen.getByText("ALTERADO")).toBeTruthy(), { timeout: 3000 });
  });

  it("⚠️ laudo SEM digital não acusa nada — é documento antigo", async () => {
    // Acusar o histórico inteiro do hospital de adulteração por causa de
    // uma migração nova seria o pior alarme falso possível.
    render(<AbaExames sb={bancoCom({ ...COM_RESULTADO, resultados: [laudo({ conteudo_hash: null })] })}
      paciente={PACIENTE} currentUser={USER} />);
    await waitFor(() => expect(screen.getAllByText(/Potássio/).length).toBeGreaterThan(0));
    expect(screen.queryByText("ALTERADO")).toBeNull();
  });

  it("⚠️ nem o íntegro ganha selo — selo em toda linha vira ruído", async () => {
    // E ruído é o que faz ninguém ver o dia em que ele mudar.
    const { canonicoResultado } = await import("../clinico/impressao-digital.js");
    const { createHash } = await import("node:crypto");
    const base = laudo({});
    const hash = createHash("sha256").update(canonicoResultado(base), "utf8").digest("hex");
    render(<AbaExames sb={bancoCom({ ...COM_RESULTADO, resultados: [{ ...base, conteudo_hash: hash }] })}
      paciente={PACIENTE} currentUser={USER} />);
    await waitFor(() => expect(screen.getAllByText(/Potássio/).length).toBeGreaterThan(0));
    expect(screen.queryByText("ALTERADO")).toBeNull();
    expect(screen.queryByText("Íntegro")).toBeNull();
  });
});

describe("na internação, a aba lê pelo EPISÓDIO", () => {
  it("🔴 com `episodioId`, lê episódio + PS de origem — e não só o atendimento", async () => {
    // `paciente.id` aqui NÃO é atendimento de PS: no prontuário da internação
    // a aba recebe o episódio. Ler `ps_atendimento_id=eq.<paciente.id>`
    // mostraria os exames de outra pessoa.
    const sb = bancoCom(UM_EXAME);
    render(<AbaExames sb={sb} paciente={{ prontuario: "T9016", iniciais: "I.A." }} currentUser={USER}
      episodioId={42} psAtendimentoId={7} />);
    await waitFor(() => expect(screen.getByText(/Hemograma completo/)).toBeTruthy());
    const leituras = sb.chamadas.filter(c => c.startsWith("sadt_pedidos"));
    expect(leituras).toHaveLength(1);
    expect(leituras[0]).toContain("or=(pep_episodio_id.eq.42,ps_atendimento_id.eq.7)");
  });

  it("no PS (sem `episodioId`) segue lendo pelo atendimento, como antes", async () => {
    const sb = bancoCom(UM_EXAME);
    render(<AbaExames sb={sb} paciente={PACIENTE} currentUser={USER} />);
    await waitFor(() => expect(screen.getByText(/Hemograma completo/)).toBeTruthy());
    expect(sb.chamadas.find(c => c.startsWith("sadt_pedidos"))).toContain("ps_atendimento_id=eq.7");
  });
});
