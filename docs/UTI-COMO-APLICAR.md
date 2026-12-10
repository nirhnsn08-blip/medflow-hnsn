# UTI — o que foi construído e o que você precisa fazer

**Relatório da noite de 09 para 10/12/2026.** Ninguém mergeou nada: está tudo
esperando você.

---

## 1. Antes de tudo: a ordem do merge

Há duas PRs e **a ordem importa**.

| Ordem | PR | Por quê |
|---|---|---|
| **1º** | **#306** — `feat/torre-destrava` (a dívida de RLS da Torre) | Ela criou o guarda `todo-modulo-chega-na-tela`, e a UTI nasceu em cima dele. A branch da UTI saiu de `feat/torre-destrava`, não de `main`. |
| **2º** | **a PR da UTI** — `feat/uti` | Abrir em: https://github.com/nirhnsn08-blip/medflow-hnsn/pull/new/feat/uti |

Se mergear a UTI primeiro, o diff vai parecer gigante e vai arrastar a #306
junto. Mergeando na ordem, a segunda PR mostra só a UTI.

### O git pull do trabalho do Adauam

Rodei. **Ele não subiu nada novo desde 07/12** (o último é o merge da PR #303).
Então não houve nada para casar: a UTI saiu limpa, sem conflito com ele.

---

## 2. O SQL que você precisa rodar

**Três arquivos, nesta ordem, nos DOIS bancos** (demo primeiro, HNSN depois):

```
1º  supabase/migracao-uti.sql          as sete tabelas + os 10 leitos
2º  supabase/migracao-perfis-uti.sql   os grants (sem isto o menu não mostra)
3º  supabase/migracao-rls-leitura.sql  de novo, para alcançar as sete
```

O 3º é o arquivo que já existe e que você já rodou antes — ele foi **regerado**
e agora cobre 127 tabelas em vez de 120. Rodar de novo é seguro: ele derruba e
recria as políticas de leitura.

### Por que a CI está vermelha

Está vermelha **de propósito**, em 2 testes: a catraca de migração
(`migracoes-nao-mudam.test.js`) segura tudo até o SQL rodar nos dois bancos.
**Não registrei nada em `migracoes-versoes.json`** — é você que roda, e só
depois disso o registro pode acontecer.

Quando tiver rodado nos dois bancos, me avise e eu rodo:

```powershell
node supabase/registrar-versoes.mjs --aplicar
```

Aí a CI fica verde e a PR libera o merge.

### A conferência

O `migracao-uti.sql` termina com uma consulta de conferência. Depois de rodar,
você deve ver **10 leitos** `UTI-01` a `UTI-10` no setor `UTI`.

---

## 3. O que o módulo faz — nove abas

A ordem das abas é por **frequência de uso**, não por hierarquia clínica.

### Mapa da UTI
Os dez leitos, um cartão cada. Em cada um: dispositivos, RASS, Glasgow,
BPS/CPOT, SAPS 3, modo de ventilação, mL/kg predito, ΔP, P/F, **uma tag por
infusão** — e a lista de pendências daquele leito.

Dois furos silenciosos que ele caça e que nenhum sistema mostra:
- **leito ocupado sem admissão na UTI** → o paciente não gera dispositivo-dia e
  fica fora de todo indicador;
- **admissão aberta sem leito** → o contrário.

### Checklist do dia — a tela operacional
É aqui que o módulo é usado todo dia. **Os dispositivos vêm primeiro de
propósito: eles decidem quais bundles existem.** Paciente extubado, sem central
e sem sonda vê 4 bundles em vez de 7, e responde **23 perguntas em vez de 42**.

Sete bundles: PAV, CVC, ITU/SVD, FAST HUG, mobilização, pele, delirium.

Três estados por item — Sim / Não / **N/A**. O N/A sai do denominador (cabeceira
a 30° não se aplica a paciente em prona, e contar como falha puniria o cuidado
certo); o **em branco não sai** — fica pendente. E o **"Não" pede o motivo na
hora**, num campo que abre do lado: motivo pedido depois é motivo que não se
escreve.

### 🔴 A trava que eu mais quero que você veja
**A tela não grava com dispositivo em branco.** Não é rigor: em branco gravado
como "não tem" encolhe o denominador do indicador de infecção, e a densidade de
incidência sobe sem infecção nenhuma. Em branco é "ninguém olhou", e isso tem de
ficar **sem linha** — é o **DIA CEGO**.

### Balanço hídrico
Três contas, porque são três perguntas: o **turno** (o que entrego na
passagem), as **24 h** (como foi o dia) e o **🔴 ACUMULADO** (quanto este
paciente já retém).

O acumulado é o que mata e é o que nenhum sistema mostra. +800 mL por dia é
aceitável em qualquer dia isolado; seis dias assim são **+4,8 L**.

Lançamento itemizado por via (8 entradas, 9 saídas), com sítio quando é dreno —
dois drenos não somam cegos num só. Turno em branco **aparece**, com a frase
"não é balanço zero". A perda insensível vem marcada como **estimativa**, com
calculadora do lado. Diurese em **mL/kg/h**, porque 1.200 mL é bom num paciente
de 50 kg e é oligúria num de 110 kg.

### Infusões — dose ⇄ vazão
Doze drogas. Calcula nos dois sentidos: a bomba está em 10 mL/h → que dose? A
prescrição pede 0,15 → que vazão?

**🔴 A unidade vem da DROGA, nunca de quem digita.** Noradrenalina em
µg/kg/**min**, fentanil em µg/kg/**hora** (fator **60** entre os dois),
nitroglicerina em µg/min **sem peso** (fator **70** num adulto), vasopressina em
U/min. Não existe campo de unidade livre — era por ali que entrava o erro de
sessenta vezes a dose.

As doses aparecem **uma por uma**, nunca somadas numa "dose equivalente de
noradrenalina": os fatores de conversão divergem entre as publicações, e um
fator errado faria o paciente parecer menos grave do que está.

### Ventilação e desmame
**🔴 Divide o volume corrente pelo peso PREDITO, na hora, e pinta.** Guardar
"VC 450 mL" está certo e não informa nada: 450 mL é **6,0 mL/kg** num homem de
1,80 m — protetor — e **9,4 mL/kg** numa mulher de 1,55 m — agressivo. O
ventilador mostra mililitros; a decisão é por quilo de peso predito, que vem da
**altura**, porque o pulmão não engorda.

Também calcula a **pressão de distensão** (Pplatô − PEEP), que é o parâmetro
ventilatório mais associado a mortalidade na SDRA e que quase nenhum prontuário
registra, a complacência, a relação P/F (e **se recusa** a classificar Berlin com
PEEP < 5) e o índice de Tobin.

Checklist de elegibilidade ao teste de respiração espontânea com **sete
critérios**, e um terceiro estado: *"nada reprovou ainda" não é "está
elegível"*. É o que impede que um checklist pela metade autorize uma extubação.

### Escalas, CAM-ICU e SOFA
**O RASS vem primeiro e governa o resto:**
- RASS ≤ −4 → CAM-ICU fica **NÃO AVALIÁVEL**. Não é "sem delirium" — é um
  terceiro resultado. Registrar negativo aqui é como um serviço passa a achar
  que tem prevalência baixa.
- RASS ≤ −2 → a escala de dor 0–10 **não se aplica**: quem não fala não dá nota
  para a própria dor. A tela cobra **BPS ou CPOT**.
- RASS ≤ −1 → o **MRC** fica bloqueado: zero de força em quem está sedado mede a
  sedação, não fraqueza adquirida na UTI.

**Escalas novas no catálogo:** BPS, CPOT, Ramsay, MRC (força, 12 grupos) e IMS
(mobilidade). Gravam em `enf_escalas` — **a mesma tabela da enfermaria**. Escala
de UTI não é outra espécie de escala: é escala aplicada na UTI, e o prontuário é
único.

**SOFA** com os cortes à vista. **Sistema não medido não vale zero ponto** —
zero significa órgão funcionando. "SOFA 6" e "SOFA 6 de quatro sistemas" são
informações diferentes, e a tela **se recusa a comparar** dois dias que mediram
sistemas diferentes: senão o painel "mostra melhora" no dia em que o laboratório
não rodou.

### Passagem de plantão
Uma por **turno**, da unidade inteira. O que ela faz e o caderno não faz: ela
**carimba as pendências**. O sistema junta sozinho — leito sem registro, bundle
não conforme, paciente em VM sem altura, RASS baixo sem escala comportamental —
e grava a lista **dentro** da passagem, congelada na hora.

Isso transforma *"o leito 4 está sem registro há três turnos"* numa coisa que se
**lê**, em vez de uma coisa que alguém tem de lembrar.

### Indicadores — IN 4/2010
Os dez indicadores que a Anvisa cobra todo mês. O **denominador** (paciente-dia)
vem da **admissão** — o censo sabe sem ninguém preencher. O **numerador**
(dispositivo-dia) vem do registro diário.

**🔴 E os DIAS CEGOS aparecem com nome e data, no fim da tela.** É a diferença
com o Tasy e o MV: lá o indicador é relatório de fim de mês, e o dia em que
ninguém preencheu entra na conta como "dia sem dispositivo". Aqui ele aparece
porque *"23 dias cegos"* é resmungo de reunião, e *"UTI-04, M.S.N., 14 de
dezembro"* é uma tarefa que alguém consegue fazer.

Paciente-dia conta o dia da **admissão** e não conta o dia da **alta**
(convenção dos Critérios Nacionais de IRAS). Quem conta as duas pontas infla o
denominador em um dia por paciente — numa UTI de 10 leitos com permanência média
de 5 dias, isso é **20% de erro para baixo** em toda densidade de incidência.

Conformidade de bundle é **tudo ou nada por leito-dia**, nunca média por item:
cumprir 5 de 7 não dá 71% do benefício, dá quase nada. Ninguém recebe "85% de
bundle".

### Admissão e alta
Cada passagem pela UTI é contada em separado — é o que faz a **reinternação em
24 h** existir como indicador.

Cobra **peso, altura e sexo** na beira do leito, com a explicação de que não é
cadastro: sem altura e sexo não há peso predito, e sem peso predito o sistema
não consegue dizer se a ventilação é protetora. Mostra o peso predito e a meta
de 6 mL/kg na hora em que você digita.

Registra o **SAPS 3** (exigido pela RDC 7/2010, art. 48).

---

## 4. Duas coisas que eu me recusei a fazer, e por quê

### A probabilidade de óbito do SAPS 3 sai em branco
O escore é registrado; a probabilidade **não é calculada**. As fontes públicas
que consultei **divergiam no sinal do intercepto** da equação regional da
América do Sul. Esse número alimenta a razão de mortalidade padronizada — é como
o hospital se compara com os outros. Um intercepto invertido **não apareceria
como erro**: apareceria como um serviço que mata mais (ou menos) do que mata.

Entra quando alguém conferir a equação no artigo original (Moreno, 2005). A tela
já diz isso, no lugar onde o número estaria.

### O NAS não foi implementado
Não consegui recuperar a tabela completa de pesos dos itens. O Fugulin, que já
existe no sistema, cobre carga de trabalho de enfermagem. NAS meio feito seria
pior que NAS nenhum.

---

## 5. O que os guardas do projeto pegaram de mim

Os testes acharam **seis erros meus de verdade**. Vale registrar, porque mostram
que as travas que vocês dois construíram estão funcionando:

1. **`somarDias` usava `toISOString().slice(0,10)`.** Ali a aritmética era toda
   em UTC e o atalho seria seguro — mas o padrão é proibido no projeto, e com
   razão: a mesma linha copiada para um `Date` local devolve o **dia anterior**
   no Brasil. O guarda varre o *texto*, não a intenção, e é isso que o mantém
   útil.
2. **`darAlta` colidia** com o `darAlta` do Giro de Leitos (alta do hospital).
   Alta **da UTI** é outra coisa: virou `darAltaDaUti`.
3. **A medida `pam` do SOFA colidia** com `pep_sinais_vitais.pam` e fazia um
   guarda achar que aquela dívida de outro módulo estava resolvida. Virou
   `pam_mmhg`, no código e na coluna — e a dívida volta ao radar.
4. **Duas telas elogiavam banco vazio:** "todos os ocupados têm registro" sem
   nenhum leito ocupado, e "todo dia tem registro" sem nenhum paciente-dia.
5. **A passagem de plantão** tinha sido escrita contra um schema que eu
   inventei. A tabela real é por turno, com as pendências num jsonb — desenho
   melhor, e a tela foi refeita nele.
6. Um bug meu de aritmética no balanço (`Number(null)` virando zero medido),
   pego por um teste que eu mesmo tinha escrito.

---

## 6. Os números

| | |
|---|---|
| Motores puros, testados | **7** (indicadores, delirium, gravidade, balanço, ventilação, vasoativas, bundles) |
| Testes dos motores | **218** |
| Telas | **10** + a casca |
| Tabelas novas | **7** |
| Escalas novas no catálogo | **5** (BPS, CPOT, Ramsay, MRC, IMS) |
| Protocolos/bundles | **7** |
| Lint | limpo |
| Build | verde |
| Suíte inteira | **5.620 passando**, 2 vermelhos **de propósito** (a catraca de migração) |
| Telas que renderizam com banco vazio | **10 de 10** (varredura jsdom) |

---

## 7. O que ficou faltando

- **Smoke-test no navegador de verdade.** Subi o dev server, mas ele pede login
  e eu não tenho (nem devo ter) a sua senha. A varredura de banco vazio
  renderiza as 10 telas em jsdom e todas passaram, que é o risco de tela branca
  — mas o olho no navegador é seu.
- **Alojamento/visitas, prescrição de UTI e interoperabilidade** não entraram:
  não eram o desafio, e cada um é um módulo.
- **Torre fatia 5 (SCIH)** continua pendente, de antes.

---

## 8. O que eu faria em seguida

1. Você roda os três SQL nos dois bancos e abre a tela.
2. Admite um paciente de teste no demo, com peso **e altura** — é o que destrava
   metade das contas.
3. Preenche um checklist e olha o Mapa: é a hora em que o módulo mostra se
   serve.
4. Se servir, o próximo passo natural é **escalas de plantão**, que é a dor que
   vem logo depois da UTI no roadmap.
