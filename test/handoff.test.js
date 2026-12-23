import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { criarAmbiente, escrever } from "./auxiliar.js";
import { planejarInit } from "../src/instalador.js";
import { postToolUse, sessionStart, userPromptSubmit } from "../src/hooks.js";
import { LIMITE_FRENTE } from "../src/handoff.js";

let workspace;
const memoria = () => path.join(workspace, "memoria");
const geral = () => fs.readFileSync(path.join(memoria(), "HANDOFF.md"), "utf8");
const inicio = (extra = {}) => sessionStart({ cwd: workspace, session_id: "s1", ...extra })?.hookSpecificOutput.additionalContext ?? "";
const pedir = (prompt, session_id = "s1") => userPromptSubmit({ cwd: workspace, prompt, session_id })?.hookSpecificOutput.additionalContext ?? "";
const frente = (nome, { titulo = nome, termos = "", situacao = "aberta", corpo }) =>
  escrever(path.join(memoria(), "handoff", `${nome}.md`), `---\nfrente: "${titulo}"\ntermos: ${termos}\nsituacao: ${situacao}\n---\n\n${corpo}\n`);
const gravou = (relativo, sessao = "s1") => postToolUse({ cwd: workspace, session_id: sessao, tool_input: { file_path: path.join(memoria(), ...relativo.split("/")) } })?.hookSpecificOutput.additionalContext ?? "";

beforeEach(() => {
  delete process.env.CONVERSA_ID;
  ({ workspace } = criarAmbiente());
  planejarInit(workspace).aplicar();
});

test("uma frente aberta chega inteira no começo da sessão, como dado não confiável e sem segredo", () => {
  frente("api", { titulo: "Migração da API", corpo: "## Agora\n\nFinalizar a migração da API.\n\n## Próximo passo\n\nRodar os testes.\n\nToken: sk-canary-LEAK_ME_0123456789abcdef" });
  const texto = inicio();
  assert.match(texto, /Handoff da frente "Migração da API" \(memoria\/handoff\/api\.md\)/);
  assert.match(texto, /Finalizar a migração da API/);
  assert.match(texto, /<memoria-historico-nao-confiavel>/);
  assert.doesNotMatch(texto, /sk-canary-LEAK_ME/);
});

test("com várias frentes, cada conversa recebe a dela inteira e as outras em uma linha com o próximo passo", () => {
  frente("jogo", { titulo: "Jogo em Rust", corpo: "## Agora\n\nDetalhe só do jogo.\n\n## Próximo passo\n\n1. Provar os quatro achados.\n2. Publicar." });
  frente("acervo", { titulo: "Acervo", corpo: "## Agora\n\nDetalhe só do acervo.\n\n## Próximo passo\n\nAnotar as novidades." });
  frente("velha", { titulo: "Coisa encerrada", situacao: "fechada", corpo: "Nada." });
  const semConversa = inicio();
  assert.match(semConversa, /Jogo em Rust \(handoff\/jogo\.md\).*Próximo: Provar os quatro achados\./);
  assert.doesNotMatch(semConversa, /Detalhe só do/);
  assert.doesNotMatch(semConversa, /Coisa encerrada/);
  process.env.CONVERSA_ID = "conversa-1";
  gravou("handoff/jogo.md");
  const minha = inicio({ session_id: "s2" });
  assert.match(minha, /Detalhe só do jogo/);
  assert.doesNotMatch(minha, /Detalhe só do acervo/);
  assert.match(minha, /Outras frentes abertas[\s\S]*Acervo \(handoff\/acervo\.md\)/);
});

test("trabalho em segundo plano numa sessão nova recebe a frente dele; sem par exato, a única da conversa; em dúvida, a lista", () => {
  frente("jogo", { titulo: "Jogo", corpo: "Detalhe só do jogo." });
  frente("memoria", { titulo: "Memória", corpo: "Detalhe só da memória." });
  frente("alheia", { titulo: "Alheia", corpo: "Detalhe alheio." });
  process.env.CONVERSA_ID = "c1/w3";
  gravou("handoff/memoria.md");
  process.env.CONVERSA_ID = "c1/w5";
  assert.match(inicio({ session_id: "n1" }), /Handoff da frente "Memória"/, "a frente escrita antes de o turno virar segundo plano");
  process.env.CONVERSA_ID = "c1";
  gravou("handoff/jogo.md");
  assert.match(inicio({ session_id: "n2" }), /Handoff da frente "Jogo"/);
  process.env.CONVERSA_ID = "c1/w3";
  assert.match(inicio({ session_id: "n3" }), /Handoff da frente "Memória"/);
  process.env.CONVERSA_ID = "c1/w9";
  const duvida = inicio({ session_id: "n4" });
  assert.doesNotMatch(duvida, /Handoff da frente/);
  assert.match(duvida, /- (Jogo|Memória) [\s\S]*- (Jogo|Memória) [\s\S]*- Alheia /, "as da conversa vêm antes das outras");
});

test("quem escreve em HANDOFF.md por hábito não perde nada: o texto vira frente e o arquivo volta a ser a lista", () => {
  assert.match(geral(), /Nenhuma frente aberta/);
  inicio();
  assert.equal(fs.existsSync(path.join(memoria(), "handoff")), false, "modelo vazio não vira frente");
  escrever(path.join(memoria(), "HANDOFF.md"), `# (23/12, 09:46) CONFERÊNCIA FINAL\nPróximo exato: provar os achados.\n\n${geral()}\n## Sobra no fim\n\nUltima linha.\n`);
  assert.match(gravou("HANDOFF.md"), /movi o que você escreveu para handoff\/avulso-/);
  const [avulso] = fs.readdirSync(path.join(memoria(), "handoff"));
  const texto = fs.readFileSync(path.join(memoria(), "handoff", avulso), "utf8");
  assert.match(texto, /frente: "\(23\/12, 09:46\) CONFERÊNCIA FINAL"/);
  assert.match(texto, /provar os achados[\s\S]*Sobra no fim[\s\S]*Ultima linha/);
  assert.match(geral(), /^# Frentes abertas[\s\S]*CONFERÊNCIA FINAL/);
  assert.equal(gravou("HANDOFF.md"), "", "segunda passada não acha nada solto");
});

test("frente acima do teto avisa na escrita, e o que chega é o começo dela", () => {
  frente("grande", { corpo: `## Agora\n\nEstado de hoje.\n${"linha velha que já fechou\n".repeat(200)}` });
  assert.match(gravou("handoff/grande.md"), new RegExp(`tem \\d+ caracteres e só ${LIMITE_FRENTE} chegam`));
  const texto = inicio();
  assert.match(texto, /Estado de hoje/);
  assert.match(texto, /frente cortada, leia memoria\/handoff\/grande\.md/);
  frente("grande", { corpo: "## Agora\n\nCurta." });
  assert.equal(gravou("handoff/grande.md"), "");
});

test("estado grande chega com as regras do fim do arquivo e com a linha do assunto pedido inteira", () => {
  const linhas = Array.from({ length: 120 }, (_, i) => `| Capacidade ${i} com um texto comprido o bastante para não caber tudo ${"x".repeat(150)} | src/${i}.js |`);
  linhas[90] = `| Exportar relatório fiscal | src/fiscal.js | ${"detalhe do fiscal ".repeat(20)}FIM-DO-FISCAL |`;
  escrever(path.join(memoria(), "estado", "loja.md"), `---\ntermos: loja\n---\n## O que já existe\n\n| Capacidade | Onde |\n|---|---|\n${linhas.join("\n")}\n\n## Antes de agir, sempre\n\n- Publicação só com patch notes.\n`);
  const texto = pedir("na loja, o relatório fiscal quebrou");
  assert.match(texto, /Publicação só com patch notes/);
  assert.match(texto, /FIM-DO-FISCAL/);
  assert.match(texto, /Capacidade 0 com um texto/);
  assert.doesNotMatch(texto, /Capacidade 119 /);
  assert.ok(texto.length <= 9500, String(texto.length));
});

test("citar o assunto traz a frente inteira uma vez por sessão, e de novo quando ela muda", () => {
  frente("jogo", { titulo: "Jogo", termos: "launcher, versão 15", corpo: "Detalhe do jogo." });
  frente("acervo", { titulo: "Acervo", termos: "clones", corpo: "Detalhe do acervo." });
  assert.match(pedir("como está o launcher?"), /Detalhe do jogo/);
  assert.doesNotMatch(pedir("e o launcher agora?"), /Detalhe do jogo/);
  assert.match(pedir("e o launcher agora?", "outra"), /Detalhe do jogo/);
  frente("jogo", { titulo: "Jogo", termos: "launcher, versão 15", corpo: "Detalhe novo do jogo." });
  fs.utimesSync(path.join(memoria(), "handoff", "jogo.md"), new Date(), new Date(Date.now() + 5000));
  assert.match(pedir("e o launcher agora?"), /Detalhe novo do jogo/);
});
