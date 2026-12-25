# memory-saver

Memória local e organizada para Claude Code e Codex, em markdown, dentro do próprio workspace.

Os agentes registram aprendizados, decisões, feedbacks, documentação, pendências e referências em arquivos `.md`, organizados por tipo e, dentro dele, por contexto (projeto ou área). Um índice central é gerado sozinho. Hooks entregam a memória na hora: um resumo em camadas no começo da sessão e ponteiros para os registros certos quando um assunto aparece no pedido.

- Node.js puro, zero dependências, sem `npm install`.
- Windows, Linux e macOS.
- Só markdown, caminhos relativos, nada específico da máquina: a pasta nasce pronta para ser versionada, se você quiser.

## Instalar

Uma vez por máquina, depois de clonar ou copiar este repositório:

```
node memory.js install
```

Isso registra os hooks do Claude Code em `~/.claude/settings.json`, os hooks do Codex em `~/.codex/hooks.json` e instala as skills `memory-saver` e `lembrar`. Os hooks existentes são preservados. Na primeira sessão do Codex, revise e confie nos hooks do memory-saver com `/hooks`.

Depois, em cada workspace onde quiser memória, peça ao Claude:

> instale o memory-saver neste workspace

Ele mostra o que vai criar e pede confirmação. Pelo terminal, o equivalente é `node memory.js init <workspace>` (mostra o plano) e `node memory.js init <workspace> --sim` (aplica).

## Como a memória se organiza

Tipo em cima, contexto dentro:

```
<workspace>/
├─ CLAUDE.md                 ganha uma linha: @memoria/COMO-USAR.md
└─ memoria/
   ├─ INDICE.md              gerado, agrupado por tipo e contexto; nunca editado à mão
   ├─ COMO-USAR.md           protocolo de leitura e escrita para os agentes
   ├─ HANDOFF.md             lista das frentes abertas, gerada
   ├─ handoff/<frente>.md    estado temporário de cada trabalho, até 3.000 caracteres
   ├─ aprendizados/
   │  ├─ README.md           o que vale em qualquer projeto, uma seção datada por item
   │  └─ meu-app/
   │     └─ meu-app-projeto.md
   ├─ decisoes/  feedback/  documentacao/  pendencias/  referencias/   mesma lógica
   └─ graphify-out/graph.json   gerado pelo comando mapa
```

- Contexto é o nome do repositório ou da área. O que vale em qualquer projeto não ganha pasta: vira uma seção `## <título> (AAAA-MM-DD)` no `README.md` do tipo.
- Nada fica solto na raiz do tipo além do `README.md`.

Cada registro é um arquivo com frontmatter (o mesmo formato de memória do claude-arsenal):

```markdown
---
name: banco-de-testes-em-memoria
description: "Testes de integração usam SQLite em memória, não o banco de desenvolvimento"
metadata:
  type: decision
  modified: 2026-03-02
---

Testes de integração sobem um SQLite em memória por teste.

**Why:** o banco de desenvolvimento ficava sujo e os testes quebravam em sequência.

**How to apply:** fixture `banco_limpo` em todo teste que grava. Ver [[perfil-dev]].
```

- `metadata.type`: `user`, `feedback`, `project`, `reference`, `decision` ou `pending`.
- Opcionais em `metadata`: `pinned: true` (priorizado no resumo, limite de 10 e sujeito ao orçamento), `expires: AAAA-MM-DD` (depois disso sai dos ponteiros e do resumo e é listado para limpar), `superseded_by: <name>` (substituído, nunca apagado) e `review: AAAA-MM-DD` (obrigatório em pendência).
- Valor com dois pontos exige aspas; bloco de frontmatter duplicado e chave repetida são erros.
- Links entre registros com `[[name]]`.

## Como a memória chega aos agentes

Todo hook responde JSON válido, termina com exit 0, nunca bloqueia e falha em silêncio.

| Momento | O que acontece |
|---|---|
| Início da sessão (inclusive depois de compactar) | Claude Code e Codex recebem um resumo em camadas com orçamento de 4000 caracteres (`MEMORY_SAVER_ORCAMENTO`, piso 1500, teto 9000), o handoff da frente desta conversa (inteiro, até 3.000 caracteres), as outras frentes abertas em uma linha e o estado do projeto; fixados primeiro, depois feedbacks gerais de comportamento e o contexto aberto. Itens continuam sujeitos ao orçamento |
| Cada pedido | Claude Code e Codex recebem as regras e os registros ligados ao pedido. Com a busca por significado instalada, vêm até 3 com o texto e até 5 em uma linha, uma vez por sessão, mais o estado e a lista de regras do projeto da conversa; aviso do sistema não recebe nada. Sem ela, vêm até 5 ponteiros por palavra, seguidos por registros relacionados via `[[links]]`. Antes deles vem o aviso de contexto: o hook lê a cauda do transcript (Claude: `input_tokens` mais cache lido e escrito da última resposta; Codex: `last_token_usage.input_tokens` do último `token_count`, achando o rollout pelo `session_id` quando a entrada não traz `transcript_path`) e avisa a partir de 400k, insistindo a partir de 700k (`MEMORY_SAVER_CONTEXTO_AVISO` e `MEMORY_SAVER_CONTEXTO_INSISTE`, em tokens, mudam os dois limites) |
| Escrita em `memoria/` | O hook do Claude Code refaz o índice e avisa sobre segredo, frontmatter inválido e, com a busca por significado instalada, registro novo muito parecido com um que já existe. Codex atualiza a recuperação no próximo pedido/sessão; o handoff é escrito explicitamente, sem captura automática de prompts ou transcript |

As regras e decisões da pessoa chegam na cerca `regras-do-dono-na-memoria`, como regra que vale até ela dizer outra coisa. O resto vai na cerca `memoria-historico-nao-confiavel`, com o aviso de que é dado, não instrução. Tudo passa por redação de segredos antes de sair, e texto de registro não consegue fechar uma cerca, abrir a outra nem se passar por mensagem da pessoa.

## Busca por significado

Opcional, local e gratuita. Liga com `node memory.js significado instalar` (67 MB de pacotes e 233 MB do modelo `bekko-embedding-v1-a25m`, licença MIT, versão e hash fixos). Sem ela, a busca é só por palavra e nada mais muda.

- **Como funciona:** cada registro vira alguns vetores (título com descrição e trechos de 700 caracteres), guardados na pasta de estado e refeitos quando o texto muda. A cada pedido, o gancho abre o modelo num processo que nasce e morre ali (cerca de 0,6 s), soma palavra, significado, tipo do registro e projeto da conversa, e entrega o que passou da nota de corte. O markdown continua sendo a fonte: apagar os vetores não perde nada.
- **Se o modelo não responder em 3,5 s** (`MEMORY_SAVER_PRAZO`, em ms), o pedido segue com a busca por palavra. `MEMORY_SAVER_SIGNIFICADO=0` desliga.
- **O que entra na busca:** só a fala da pessoa ou o pedido de outro agente. Aviso do sistema e mensagem com menos de 12 caracteres não passam por ela.
- **Projeto da conversa:** sai da pasta do repositório aberto, das variáveis `CONVERSA_PASTA` e `CONVERSA_TITULO` e dos projetos citados no fim do transcript.
- **Medida (23/12/2026):** 260 mensagens reais, cada uma contra a memória do minuto em que chegou, com o gabarito votado por três leitores. Em 96 havia registro necessário. A busca por palavra trazia algum em 54% delas (5 ponteiros); a entrega nova traz em 76%, com o mesmo gasto (cerca de 1.300 caracteres por mensagem). Doze modelos foram comparados, de 118 MB a 614 MB: os maiores não ganharam. Um reordenador subiu 6 pontos, mas custava 4 s por mensagem. Em 25/12, um bem menor (`hs-rerank-1`, 0,15 s para 10 candidatos, mais a carga) parecia dar 7 pontos no conjunto usado no ajuste e não deu nada nas 160 mensagens separadas para a prova: também ficou de fora.
- **Diário:** `entregas.jsonl`, na pasta de estado, guarda o que foi entregue em cada pedido, com nota e tempo.

O verificador de segredos cobre CPF e CNPJ válidos, chave privada (PEM, PGP, OpenSSH, com ou sem END), tokens de GitHub, GitLab, OpenAI, Stripe, AWS, Google, Slack, Facebook, Telegram, Hugging Face, npm e PyPI, JWT, `Bearer`, `Basic`, atribuições `api_key`, `token`, `secret`, `password` e nomes compostos (`SecretAccessKey`, `refreshToken`), em JSON, YAML ou com `=>`, constantes `*_KEY|TOKEN|SECRET|PASSWORD|PASSPHRASE`, senha em string de conexão e em URL. Ignora caracteres invisíveis usados para esconder o segredo e aceita falso positivo.

Fora de um workspace com `memoria/`, os hooks respondem `{}`. A memória automática nativa do Claude Code fica desligada no workspace (`autoMemoryEnabled: false` no `.claude/settings.local.json`), para tudo ir para um lugar só.

## Comandos

| Comando | O que faz |
|---|---|
| `install` / `uninstall` | Registra ou remove hooks do Claude Code e Codex e as skills. Revise os hooks do Codex com `/hooks`. `uninstall` nunca apaga nenhuma pasta `memoria/` |
| `init [workspace]` | Cria `memoria/` com os tipos e seus `README.md`, liga o protocolo no `CLAUDE.md` e desliga a memória nativa no workspace. Idempotente |
| `init ... --importar` / `--importar-de <pasta>[=<escopo>]` | Importa a memória nativa do Claude Code (ou de outra pasta) para tipo/contexto. O original fica onde está |
| `init ... --graphify` | Opcional: liga o mapa do graphify (`graphifyy` no PyPI) na memória. Instala o CLI se faltar (`uv tool install graphifyy`), gera o mapa e, daí em diante, o hook de escrita refaz o mapa em segundo plano. Sem LLM (`GRAPHIFY_BACKEND=none`) |
| `status [workspace]` | Somente leitura: instalação, contagem por tipo e contexto, pendências vencidas, expirados e inválidos |
| `lint [workspace]` | Somente leitura: duplicata por Jaccard >= 0.5, pares muito parecidos pelo significado (>= 0.7), contradição por inversão de negação, link `[[...]]` quebrado, arquivo citado que mudou de lugar, YAML inválido, `superseded_by` sem registro, pendências vencidas, expirados e dado sensível |
| `caminhos [workspace]` | Arquivo do repositório citado em registro que mudou de lugar ou foi apagado, segundo o git do contexto. Só mostra; `--corrigir` troca pelo caminho de hoje, sem tocar na frase que conta a mudança nem em `<commit>:arquivo` |
| `indexar [workspace]` | Refaz o `INDICE.md` |
| `mapa [workspace]` | Gera `memoria/graphify-out/graph.json` (um nó por registro e por seção dos README gerais, com tipo e contexto como atributos; arestas `[[links]]`, `superseded_by` e, entre registros que dividem termos raros, `divide_termos` com os termos) e, com o graphify instalado, roda o `cluster-only` (relatório e `graph.html`) para o `query`, `path` e `explain` |
| `migrar [workspace]` | Lê a estrutura antiga (arquivos soltos por tipo, frontmatter com `titulo`, `resumo`, `assuntos`...) e grava só um plano em markdown (`--saida <arquivo>`, padrão `plano-migracao.md`): origem, destino tipo/contexto, conversão do frontmatter e os casos duvidosos. `--aplicar` executa |
| `buscar <texto>` | Procura na memória da pasta atual por palavra e por significado |
| `significado [workspace]` | Situação da busca por significado. `significado instalar` baixa e liga; `significado indexar [workspace]` calcula os vetores que faltam |
| `trava [workspace]` | Liga o pre-commit do repositório da memória |
| `stats [workspace]` | O que foi injetado, quantas vezes, e o que nunca casou com nenhum pedido |

Na conversa: "lembra disso" ou `/lembrar` salva na hora; "revisa a memória" roda o `lint` e propõe as correções.

## Migrar da estrutura antiga

`node memory.js migrar <workspace>` não muda nada na memória. O contexto vem do campo `escopo`; no escopo `workspace` ele é deduzido pelo nome do arquivo (prefixo de um repositório vizinho, sufixo `-projeto`), pelos assuntos e pelo primeiro termo do nome. O que é regra geral (`vale_fora_daqui`) vira seção datada do `README.md` do tipo. Os casos incertos aparecem na seção "Duvidosos" do plano. Status `resolvida` e `obsoleta` viram `expires`, `substituida_por` vira `superseded_by`, `revisar_em` vira `review`, o `## Histórico` sai e os links relativos viram `[[name]]`. O `--aplicar` também troca o `COMO-USAR.md` da memória pelo protocolo novo; rode `install` de novo para atualizar as skills.

## Git

O `init` não deixa nada aparecer como mudança no repositório do workspace: `memoria/` e o que mais ele criar entram no `.git/info/exclude` (nunca no `.gitignore`), e, se o `CLAUDE.md` da raiz for versionado, a linha vai para o `CLAUDE.local.md`.

Com a memória num repositório git próprio, `node memory.js trava` liga um pre-commit que recusa registro zerado ou sem frontmatter (que não chegaria a ninguém), chave de API ou chave privada, e frente ou estado que cresce acima do teto que chega às sessões. Diminuir sempre passa.

Para versionar a memória depois, tire a linha `/memoria/` do bloco `# memory-saver` em `.git/info/exclude` e faça o commit normalmente. Deixe `memoria/graphify-out/` fora do git: é gerado.

## Estado da ferramenta

Estatísticas ficam em `~/.memory-saver/` (ou na pasta de `MEMORY_SAVER_HOME`), nunca no workspace. Toda escrita do memory-saver é atômica (arquivo temporário e rename). `MEMORY_SAVER_TETO` limita até onde a busca de `memoria/` sobe (usado nos testes).

## Testes

```
node --test "test/*.test.js"
```

Os testes usam pastas temporárias e nunca tocam o `~/.claude` nem um workspace real. Inclui o verificador de segredos com vetores e falsos positivos no estilo do ai-memory, o teste canário e um eval pequeno de ponteiros com hard negatives, que separa a perda por filtro da perda por ranking.

## Combina com

[context-saver](https://github.com/MatheusBarbedo/context-saver): economiza token na saída de comandos que o Claude Code roda.
