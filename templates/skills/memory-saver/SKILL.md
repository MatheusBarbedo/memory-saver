---
name: memory-saver
description: Memória local do workspace em markdown (pasta memoria/). Use quando o usuário pedir "instale o memory-saver neste workspace", "lembra disso", "guarda isso na memória", "revisa a memória", "status da memória", ou quando houver feedback, decisão, aprendizado, pendência ou referência que valha registrar num workspace que tem memoria/COMO-USAR.md. NÃO use para dependência de projeto nem para a memória automática nativa.
---

# memory-saver

A CLI fica em `{{MEMORY_JS}}`. Os comandos são `node "{{MEMORY_JS}}" <comando> [workspace]`.

A memória fica em `memoria/<tipo>/<contexto>/<nome>.md` (tipo em cima, contexto dentro), com `README.md` geral por tipo para o que vale em qualquer projeto. O registro tem frontmatter `name`, `description`, `metadata.type` e `metadata.modified`. O protocolo completo está em `memoria/COMO-USAR.md`. Regra e decisão da pessoa (`feedback` e `decisoes`) valem até ela dizer outra coisa; o resto é histórico para conferir. A instrução atual sempre vence.

## "Instale o memory-saver neste workspace"

1. Workspace padrão: a pasta atual. Confirme com o usuário.
2. Rode `init <workspace>` sem `--sim`: ele só mostra o que vai criar e se achou memória nativa para importar.
3. Mostre o plano. Com o OK, rode de novo com `--sim`. Se o usuário quiser importar a memória nativa encontrada, acrescente `--importar`. Para trazer de outra pasta de memória: `--importar-de "<pasta>"` ou `--importar-de "<pasta>=<escopo>"`.
4. Resuma o que foi criado e lembre que a memória passa a aparecer a partir da próxima sessão.

## "Lembra disso" ou /lembrar

Salve na hora seguindo `memoria/COMO-USAR.md`: só o que vale depois, procure registro parecido antes de criar, escolha tipo e contexto, e avise em uma linha o que salvou e onde. Sem `memoria/` no workspace, ofereça instalar.

## "Revisa a memória"

Rode `lint <workspace>` (somente leitura), mostre os achados agrupados e proponha as correções: duplicata para juntar, par muito parecido (ler os dois: junta, marca o que perdeu a vez ou deixa), contradição (a decisão mais nova vence e a antiga ganha `superseded_by`, sem apagar), link `[[...]]` quebrado, arquivo citado que mudou de lugar (`caminhos --corrigir`), frontmatter inválido, expirados, pendências vencidas e dado sensível para tirar. Corrija o registro em vez de apagar, e só altere com o OK do usuário.

## Outros

- `buscar "<assunto>"`: procura na memória da pasta atual por palavra e por significado (acha com outras palavras).
- `significado`: situação da busca por significado; `significado instalar` baixa o modelo local (cerca de 230 MB, gratuito) e `significado indexar <workspace>` calcula os vetores que faltam.
- `status <workspace>`: contagem por tipo e contexto, vencidos e inválidos (somente leitura).
- `caminhos <workspace>`: arquivo citado em registro que mudou de lugar ou foi apagado (somente leitura); `--corrigir` troca pelo caminho de hoje, onde o git sabe qual é.
- `stats <workspace>`: o que foi injetado e o que nunca casou com nenhum pedido.
- `indexar <workspace>`: refaz o `INDICE.md`.
- `mapa <workspace>`: gera `memoria/graphify-out/graph.json` para o graphify (`graphify cluster-only`, `query`, `path`, `explain`).
- `migrar <workspace>`: gera só o plano para a estrutura tipo/contexto a partir da estrutura antiga. Mostre o plano ao usuário; `--aplicar` só com o OK dele.
