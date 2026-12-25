import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { criarAmbiente, escrever, registro } from "./auxiliar.js";
import { arquivosCitados, conferirCitados } from "../src/citados.js";
import { lint } from "../src/relatorios.js";

const MEMORY_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "memory.js");
const HOJE = "2026-12-25";
let ambiente;
const memoria = () => path.join(ambiente.workspace, "memoria");
const loja = (...partes) => path.join(ambiente.workspace, "loja", ...partes);
const git = (...argumentos) => {
  const resultado = spawnSync("git", ["-c", "user.name=Teste", "-c", "user.email=teste@exemplo.invalid", "-c", "core.autocrlf=false", ...argumentos], { cwd: loja(), encoding: "utf8" });
  assert.equal(resultado.status, 0, resultado.stderr);
};
const lerRegistro = nome => fs.readFileSync(path.join(memoria(), "aprendizados", "loja", `${nome}.md`), "utf8");
const codigo = nome => Array.from({ length: 20 }, (_, i) => `export const ${nome}${i} = ${i};`).join("\n");

beforeEach(() => {
  ambiente = criarAmbiente();
  escrever(path.join(memoria(), "COMO-USAR.md"), "protocolo\n");
  for (const nome of ["carrinho", "frete", "cupom"]) escrever(loja("src", `${nome}.js`), codigo(nome));
  escrever(loja("poc", "mede.py"), codigo("mede"));
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "começo");
  fs.mkdirSync(loja("src", "venda"));
  git("mv", "src/carrinho.js", "src/venda/carrinho.js");
  git("commit", "-q", "-m", "separa a venda");
  git("mv", "src/venda/carrinho.js", "src/venda/carrinho.ts");
  fs.mkdirSync(loja("jogos"));
  git("mv", "poc", "jogos/poc");
  git("rm", "-q", "src/cupom.js");
  git("commit", "-q", "-m", "vira TypeScript");
});
afterEach(() => fs.rmSync(ambiente.tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

test("acha os caminhos entre crases, com linha e dentro de comando, e ignora texto e endereço", () => {
  assert.deepEqual(arquivosCitados("Em `src/a.js:12-30` e `node tools/b.mjs --x`; ver `src/a.js` e `docs/decisões/ação.md`. Fora de crase src/c.js; `https://x.y/z.js`, `pasta/` e `nome.js` não contam."), ["src/a.js", "tools/b.mjs", "docs/decisões/ação.md"]);
});

test("nome apagado que nasce de novo com outro conteúdo não arrasta quem apontava para o antigo", () => {
  escrever(loja("src", "vale.js"), codigo("vale"));
  git("add", "-A");
  git("commit", "-q", "-m", "vale");
  git("mv", "src/vale.js", "src/bonus.js");
  git("commit", "-q", "-m", "vale vira bônus");
  git("rm", "-q", "src/bonus.js");
  git("commit", "-q", "-m", "sai o bônus");
  escrever(loja("src", "bonus.js"), "outra coisa\n".repeat(30));
  git("add", "-A");
  git("commit", "-q", "-m", "outro bônus");
  fs.mkdirSync(loja("lib"));
  git("mv", "src/bonus.js", "lib/premio.js");
  git("commit", "-q", "-m", "bônus novo vira prêmio");
  registro(ambiente.workspace, "aprendizados", "loja", "vales", { description: "loja: vales", type: "project" }, "O vale morava em `src/vale.js`; o bônus, em `src/bonus.js`.\n");
  assert.deepEqual(conferirCitados(memoria(), HOJE).map(({ era, virou }) => [era, virou]), [["src/vale.js", null], ["src/bonus.js", "lib/premio.js"]]);
});

test("acusa o arquivo que mudou de lugar com o lugar de hoje, e o apagado sem lugar; o resto fica quieto", () => {
  registro(ambiente.workspace, "aprendizados", "loja", "carrinho-trava", { description: "loja: o carrinho trava em `src/carrinho.js`", type: "project" }, "O `src/frete.js` continua no lugar. O cupom vivia em `src/cupom.js`.\n");
  registro(ambiente.workspace, "aprendizados", "loja", "de-fora", { description: "loja: molde de outro projeto", type: "project" }, "Lá é `src/nunca-existiu.js`, e o nome segue `src/AAAA-nome.txt`.\n");
  registro(ambiente.workspace, "aprendizados", "loja", "medida", { description: "loja: medir pela pasta jogos", type: "project" }, "Dentro de jogos, rodar `poc/mede.py`.\n");
  registro(ambiente.workspace, "aprendizados", "loja", "vencido", { description: "loja: antigo", type: "project", expires: "2020-01-01" }, "Em `src/carrinho.js`.\n");
  registro(ambiente.workspace, "aprendizados", "sem-repositorio", "solto", { description: "sem git", type: "project" }, "Em `src/carrinho.js`.\n");
  assert.deepEqual(conferirCitados(memoria(), HOJE).map(({ id, era, virou }) => [path.posix.basename(id), era, virou]), [
    ["carrinho-trava.md", "src/carrinho.js", "src/venda/carrinho.ts"],
    ["carrinho-trava.md", "src/cupom.js", null],
  ]);
  assert.deepEqual(lint(memoria()).citadosQueMudaram, ["aprendizados/loja/carrinho-trava.md: src/carrinho.js agora é src/venda/carrinho.ts", "aprendizados/loja/carrinho-trava.md: src/cupom.js foi apagado"]);
});

test("caminhos só mostra; com --corrigir troca o caminho inteiro, sem tocar no que se parece com ele", () => {
  registro(ambiente.workspace, "aprendizados", "loja", "carrinho-trava", { description: "loja: o carrinho trava em src/carrinho.js", type: "project" }, "Em `src/carrinho.js:40`, não em `velho/src/carrinho.js` nem em `src/carrinho.json`.\nVer com `git show abc123:src/carrinho.js`.\nO `src/carrinho.js` foi movido para `src/venda/carrinho.ts`.\n");
  const antes = lerRegistro("carrinho-trava");
  const rodar = (...extra) => spawnSync(process.execPath, [MEMORY_JS, "caminhos", ambiente.workspace, ...extra], { encoding: "utf8", env: process.env });
  assert.match(rodar().stdout, /src\/carrinho\.js -> src\/venda\/carrinho\.ts/);
  assert.equal(lerRegistro("carrinho-trava"), antes);
  assert.match(rodar("--corrigir").stdout, /Registros corrigidos \(1\)/);
  const depois = lerRegistro("carrinho-trava");
  assert.match(depois, /trava em src\/venda\/carrinho\.ts/);
  assert.match(depois, /Em `src\/venda\/carrinho\.ts`, não em `velho\/src\/carrinho\.js` nem em `src\/carrinho\.json`/);
  assert.match(depois, /`git show abc123:src\/carrinho\.js`/, "o nome de um commit antigo não muda");
  assert.match(depois, /O `src\/carrinho\.js` foi movido para `src\/venda\/carrinho\.ts`/, "a frase que conta a mudança não muda");
});
