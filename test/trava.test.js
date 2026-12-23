import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { criarAmbiente, escrever, registro } from "./auxiliar.js";
import { ligarTrava } from "../src/conferir-commit.js";

let ambiente;
const memoria = () => path.join(ambiente.workspace, "memoria");
const git = (...argumentos) => spawnSync("git", ["-c", "user.name=Teste", "-c", "user.email=teste@exemplo.invalid", "-c", "core.autocrlf=false", ...argumentos], { cwd: memoria(), encoding: "utf8" });
const comitar = (...arquivos) => { git("add", "--", ...arquivos); return git("commit", "-m", "Atualiza a memória", "--", ...arquivos); };
const frente = (tamanho, situacao = "aberta") => `---\nfrente: "x"\nsituacao: ${situacao}\n---\n\n${"a".repeat(tamanho)}\n`;

beforeEach(() => {
  ambiente = criarAmbiente();
  escrever(path.join(memoria(), "COMO-USAR.md"), "protocolo\n");
  git("init", "-q", "-b", "main");
  assert.equal(ligarTrava(memoria()).ligada, true);
  assert.equal(comitar("COMO-USAR.md").status, 0);
});
afterEach(() => fs.rmSync(ambiente.tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

test("a trava recusa arquivo zerado, registro sem frontmatter e chave de API, e deixa passar o registro bom", () => {
  registro(ambiente.workspace, "feedback", "loja", "boa", { description: "regra boa", type: "feedback" });
  assert.equal(comitar("feedback/loja/boa.md").status, 0);
  escrever(path.join(memoria(), "feedback", "loja", "boa.md"), "\u0000".repeat(300));
  const zerado = comitar("feedback/loja/boa.md");
  assert.notEqual(zerado.status, 0);
  assert.match(zerado.stderr, /feedback\/loja\/boa\.md está corrompido \(bytes zerados\): recupere com git show HEAD:/);
  git("restore", "--staged", "--worktree", "feedback/loja/boa.md");
  escrever(path.join(memoria(), "decisoes", "loja", "solta.md"), "sem cabeçalho\n");
  assert.match(comitar("decisoes/loja/solta.md").stderr, /não chegaria a ninguém: sem frontmatter/);
  git("rm", "--cached", "-q", "decisoes/loja/solta.md");
  registro(ambiente.workspace, "referencias", "loja", "chave", { description: "onde fica", type: "reference" }, `Chave: ${["sk", "proj", "abcdefghijklmnopqrstuvwx1234"].join("-")}\n`);
  assert.match(comitar("referencias/loja/chave.md").stderr, /chave de API na linha/);
});

test("frente e estado acima do teto não crescem; diminuir, fechar e o que já estava passam", () => {
  escrever(path.join(memoria(), "handoff", "jogo.md"), frente(3200));
  assert.match(comitar("handoff/jogo.md").stderr, /handoff\/jogo\.md tem 3200 caracteres e só 3000 chegam/);
  escrever(path.join(memoria(), "handoff", "jogo.md"), frente(3200, "fechada"));
  assert.equal(comitar("handoff/jogo.md").status, 0);
  escrever(path.join(memoria(), "estado", "jogo.md"), frente(9000));
  assert.match(comitar("estado/jogo.md").stderr, /só 7000 chegam[\s\S]*estado\/jogo\/<assunto>\.md/);
  assert.equal(git("commit", "--no-verify", "-m", "Estado que já era grande", "--", "estado/jogo.md").status, 0);
  escrever(path.join(memoria(), "estado", "jogo.md"), frente(8000));
  assert.equal(comitar("estado/jogo.md").status, 0, "diminuindo passa, mesmo acima do teto");
  escrever(path.join(memoria(), "estado", "jogo.md"), frente(8100));
  assert.notEqual(comitar("estado/jogo.md").status, 0);
});

test("a trava não toma o lugar de outro gancho nem se liga fora de um repositório próprio", () => {
  escrever(path.join(memoria(), ".git", "hooks", "pre-commit"), "#!/bin/sh\nexit 0\n");
  assert.match(ligarTrava(memoria()).motivo, /já existe outro gancho/);
  fs.rmSync(path.join(memoria(), ".git"), { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  assert.equal(ligarTrava(memoria()).ligada, false);
});
