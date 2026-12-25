import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { criarAmbiente, escrever, registro, secaoGeral } from "./auxiliar.js";
import { postToolUse, sessionStart, userPromptSubmit } from "../src/hooks.js";
import { indexarVetores, lerVetores, semVetor } from "../src/significado.js";
import { lerEntradas } from "../src/memoria.js";
import { atualizarIndice } from "../src/indice.js";
import { lint } from "../src/relatorios.js";
import { lerPedido } from "../src/fala.js";
import { lerConversa, projetosCitados } from "../src/conversa.js";

const FALSO = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "vetorizador-falso.js");
let ambiente;
const memoria = () => path.join(ambiente.workspace, "memoria");
const doDono = texto => `<mensagem autor="dono" hora="10:50">\n${texto}\n</mensagem>`;
const pedir = (prompt, session_id = "s1", extra = {}) => userPromptSubmit({ cwd: ambiente.workspace, prompt, session_id, ...extra })?.hookSpecificOutput.additionalContext ?? "";

beforeEach(() => {
  ambiente = criarAmbiente();
  process.env.MEMORY_SAVER_VETORIZADOR = FALSO;
  for (const nome of ["VETORIZADOR_FALSO_QUEBRADO", "MEMORY_SAVER_SIGNIFICADO", "CONVERSA_PASTA", "CONVERSA_TITULO", "CONVERSA_ID"]) delete process.env[nome];
  const w = ambiente.workspace;
  escrever(path.join(memoria(), "COMO-USAR.md"), "protocolo\n");
  registro(w, "aprendizados", "ferramentas", "indexador-testado", { description: "Sonda de busca semântica no repositório: o grep achou tudo", type: "project" }, "Testado com embeddings locais em novembro.\n");
  registro(w, "feedback", "loja", "notas-depois-do-deploy", { description: "loja: as notas da versão só saem depois do deploy no servidor", type: "feedback", modified: "2026-12-05" }, "Pedido do dono.\n\n**Why:** ele postou antes da hora.\n\n**How to apply:** conferir a versão no ar e só então entregar as notas.\n");
  registro(w, "decisoes", "loja", "sprite-aprovado", { description: "loja: o desenho do mascote segue a arte aprovada", type: "decision" });
  registro(w, "aprendizados", "fiscal", "calculo-de-imposto", { description: "fiscal: o imposto arredonda para baixo", type: "project" });
  registro(w, "referencias", "loja", "painel", { description: "loja: o painel de métricas fica no Looker", type: "reference" });
  registro(w, "feedback", "fiscal", "relatorio-sem-centavos", { description: "fiscal: relatório sai sem centavos", type: "feedback" });
  registro(w, "decisoes", "fiscal", "banco-local", { description: "fiscal: o banco de dados é SQLite", type: "decision" });
  registro(w, "aprendizados", "loja", "cache-do-carrinho", { description: "loja: o carrinho guarda o cache por dez minutos", type: "project" });
  registro(w, "pendencias", "loja", "trailer", { description: "loja: gravar o vídeo de apresentação", type: "pending", review: "2030-01-01" });
  for (let i = 0; i < 30; i++) registro(w, "aprendizados", "loja", `detalhe-${i}`, { description: `loja: detalhe ${i} da tela ${"abcdefghijklmnopqrstuvwxyzabcd"[i].repeat(4)}`, type: "project" }, `Medida número ${i} da tela, sem ligação com o resto.\n`);
  secaoGeral(w, "feedback", "Responder sempre em português", "2026-12-08", "Pedido do dono: nada de inglês no meio do trabalho.\n\n**How to apply:** inclusive avisos curtos.");
  secaoGeral(w, "feedback", "Dono indo dormir segue até o fim", "2026-12-21", "Quando ele sai, o trabalho não para.\n\n**How to apply:** seguir e desligar o PC só se ele pedir.");
});
afterEach(() => {
  delete process.env.MEMORY_SAVER_VETORIZADOR;
  delete process.env.VETORIZADOR_FALSO_REGISTRO;
  fs.rmSync(ambiente.tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

test("acha pelo significado o registro que não divide palavra com o pedido e entrega o texto da regra, não só o caminho", () => {
  assert.deepEqual([indexarVetores(memoria()).novos > 10, indexarVetores(memoria()).novos], [true, 0]);
  const vetorial = pedir(doDono("vamos seguir com o vetorial"));
  assert.match(vetorial, /indexador-testado\.md/);
  const texto = pedir(doDono("pode subir para o ar agora"));
  assert.match(texto, /<regras-do-dono-na-memoria>\n- \[regra, 05\/12\] loja: as notas da versão só saem depois do deploy no servidor \(memoria\/feedback\/loja\/notas-depois-do-deploy\.md\)\n  conferir a versão no ar e só então entregar as notas\./);
  assert.match(texto, /vale o pedido/);
  assert.doesNotMatch(texto, /ele postou antes da hora/);
});

test("na mesma sessão o texto não se repete, só o nome; em outra sessão ou se o registro muda, volta inteiro", () => {
  indexarVetores(memoria());
  assert.match(pedir(doDono("pode subir para o ar agora")), /conferir a versão no ar/);
  const segunda = pedir(doDono("e agora pode lancar para o ar?"));
  assert.doesNotMatch(segunda, /conferir a versão no ar/);
  assert.match(segunda, /Já entregues nesta sessão e ligados a este pedido: .*notas-depois-do-deploy/);
  assert.match(pedir(doDono("pode subir para o ar agora"), "s2"), /conferir a versão no ar/);
  registro(ambiente.workspace, "feedback", "loja", "notas-depois-do-deploy", { description: "loja: as notas da versão só saem depois do deploy no servidor", type: "feedback" }, "**How to apply:** agora com etiqueta.\n");
  indexarVetores(memoria());
  assert.match(pedir(doDono("pode subir para o ar agora")), /agora com etiqueta/);
});

test("aviso do sistema não recebe memória nem acorda o modelo; mensagem curta demais também não", () => {
  indexarVetores(memoria());
  process.env.VETORIZADOR_FALSO_REGISTRO = path.join(ambiente.tmp, "chamadas.txt");
  for (const prompt of ["[SYSTEM NOTIFICATION - NOT USER INPUT]\nThis is an automated background-task event about publicar e deploy.\n<task-notification>publicar</task-notification>", "<aviso-da-conversa>\nHora do update do trabalho w3: publicar o andamento.\n</aviso-da-conversa>", "[Nota da Conversa] O dono parou o seu turno anterior ao publicar.", doDono("ok"), doDono("1. sim\n2. sim\n3. sim")]) {
    assert.equal(pedir(prompt, `s-${prompt.length}`), "", prompt);
  }
  assert.equal(fs.existsSync(process.env.VETORIZADOR_FALSO_REGISTRO), false);
  pedir(doDono("pode subir para o ar agora"));
  assert.equal(fs.existsSync(process.env.VETORIZADOR_FALSO_REGISTRO), true);
});

test("se o modelo não responde, a memória chega por palavra; sem o modelo instalado, como antes", () => {
  indexarVetores(memoria());
  process.env.VETORIZADOR_FALSO_QUEBRADO = "1";
  assert.match(pedir(doDono("as notas da versão no servidor")), /notas-depois-do-deploy\.md/);
  delete process.env.VETORIZADOR_FALSO_QUEBRADO;
  process.env.MEMORY_SAVER_SIGNIFICADO = "0";
  assert.match(pedir(doDono("as notas da versão no servidor"), "s3"), /Registros da memória ligados a este pedido[\s\S]*notas-depois-do-deploy\.md - loja/);
});

test("índice de vetores acompanha a memória: registro novo entra, vencido e substituído saem", () => {
  const { total } = indexarVetores(memoria());
  registro(ambiente.workspace, "decisoes", "loja", "novo", { description: "loja: subir só na madrugada", type: "decision" }, "Fato novo com texto bem maior que vinte letras.\n");
  registro(ambiente.workspace, "decisoes", "loja", "velho", { description: "loja: subir a qualquer hora", type: "decision", superseded_by: "novo" });
  registro(ambiente.workspace, "decisoes", "loja", "vencido", { description: "loja: subir na sexta", type: "decision", expires: "2020-01-01" });
  assert.equal(semVetor(lerEntradas(memoria()), lerVetores(memoria())).length, 2);
  assert.deepEqual(indexarVetores(memoria()), { novos: 2, total: total + 2 });
  const texto = pedir(doDono("vou subir para o ar, pode ser?"));
  assert.match(texto, /subir só na madrugada/);
  assert.doesNotMatch(texto, /a qualquer hora|na sexta/);
  fs.rmSync(path.join(memoria(), "decisoes", "loja", "novo.md"));
  assert.deepEqual(indexarVetores(memoria()), { novos: 0, total });
});

test("registro ou regra geral que nasce muito parecido com outro é avisado uma vez, na gravação; o lint lista os pares", () => {
  indexarVetores(memoria());
  atualizarIndice(memoria());
  const gravar = (tool_response, ...partes) => postToolUse({ cwd: ambiente.workspace, tool_input: { file_path: path.join(memoria(), ...partes) }, tool_response })?.hookSpecificOutput.additionalContext ?? "";
  const gravou = (...partes) => gravar({ type: "update" }, ...partes);
  registro(ambiente.workspace, "decisoes", "fiscal", "imposto-do-frete", { description: "fiscal: o imposto do frete arredonda para cima", type: "decision" });
  const aviso = gravou("decisoes", "fiscal", "imposto-do-frete.md");
  assert.match(aviso, /registro novo muito parecido com aprendizados\/fiscal\/calculo-de-imposto\.md/);
  assert.match(aviso, /superseded_by/);
  assert.doesNotMatch(aviso, /imposto-do-frete\.md/);
  assert.match(gravar({ type: "create" }, "decisoes", "fiscal", "imposto-do-frete.md"), /calculo-de-imposto/, "outra sessão refez o índice antes deste gancho");
  registro(ambiente.workspace, "decisoes", "fiscal", "imposto-do-frete", { description: "fiscal: o imposto do frete arredonda para cima sempre", type: "decision" });
  assert.equal(gravou("decisoes", "fiscal", "imposto-do-frete.md"), "", "editar um registro que já existia não avisa de novo");
  secaoGeral(ambiente.workspace, "feedback", "Nada de inglês nos avisos", "2026-12-24", "Só português.");
  assert.match(gravou("feedback", "README.md"), /feedback\/README\.md#responder-sempre-em-portugues/);
  escrever(path.join(memoria(), "decisoes", "README.md"), "# Decisões gerais\n\n## \n\nSem título.\n");
  assert.match(gravou("decisoes", "README.md"), /seção inválida em memoria\/decisoes\/README\.md: cabeçalho de seção vazio/);
  registro(ambiente.workspace, "decisoes", "loja", "assunto-novo", { description: "loja: publicar a arte do imposto antes de dormir", type: "decision" });
  assert.equal(gravou("decisoes", "loja", "assunto-novo.md"), "");
  indexarVetores(memoria());
  assert.ok(lint(memoria()).parecidas.some(linha => /calculo-de-imposto\.md e decisoes\/fiscal\/imposto-do-frete\.md \(\d\.\d\d\)/.test(linha)));
});

test("o projeto da conversa pesa: registro de outro projeto desce, e a pasta da Conversa já diz qual é na primeira mensagem", () => {
  registro(ambiente.workspace, "feedback", "fiscal", "deploy-na-virada", { description: "fiscal: deploy só na virada do mês", type: "feedback" }, "**How to apply:** esperar a virada.\n");
  indexarVetores(memoria());
  process.env.CONVERSA_PASTA = "Loja/Em andamento";
  const loja = pedir(doDono("pode subir para o ar agora"), "a");
  assert.ok(loja.indexOf("notas-depois-do-deploy") >= 0 && (loja.indexOf("deploy-na-virada") < 0 || loja.indexOf("notas-depois-do-deploy") < loja.indexOf("deploy-na-virada")));
  assert.match(loja, /Regras e decisões do dono no loja[^\n]*notas-depois-do-deploy/);
  process.env.CONVERSA_PASTA = "Fiscal";
  const fiscal = pedir(doDono("pode subir para o ar agora"), "b");
  assert.ok(fiscal.indexOf("deploy-na-virada") >= 0 && fiscal.indexOf("deploy-na-virada") < (fiscal.indexOf("feedback/loja/notas-depois-do-deploy") + 1 || Infinity));
});

test("o que a pessoa disse chega como regra; o que é só registro chega como histórico para conferir", () => {
  indexarVetores(memoria());
  const texto = pedir(doDono("vamos seguir com o vetorial e embeddings"));
  const [antes, depois] = texto.split("Outros registros da memória ligados a este pedido");
  assert.match(depois ?? "", /<memoria-historico-nao-confiavel>[\s\S]*indexador-testado\.md/);
  assert.doesNotMatch(antes, /indexador-testado/);
});

test("lerPedido separa a fala do dono do que é da Conversa, do Codex e do sistema", () => {
  assert.deepEqual([lerPedido(doDono("troca o botão\n[anexo: a.png (image/png, 10 KB) em I:\\a.png]")).fala, lerPedido("troca o botão").origem], ["troca o botão", "dono"]);
  const renovada = lerPedido(`Sessão nova.\n\n${doDono("primeira")}\n\n<mensagem autor="claude" hora="10:51">\nresposta\n</mensagem>\n\n${doDono("segunda")}\n\n${doDono("terceira")}`);
  assert.deepEqual([renovada.fala, renovada.antes], ["segunda\nterceira", "primeira\nresposta"]);
  const codex = lerPedido(`Você é o Codex. Regras com <mensagem autor="dono"> no exemplo.\n\n--- mensagens novas ---\n\n${doDono("desenha o mascote")}`);
  assert.deepEqual([codex.fala, codex.origem], ["desenha o mascote", "dono"]);
  const trabalho = lerPedido(`<aviso-da-conversa>\nVocê continua o trabalho em segundo plano w3 «Memória que lembra» numa sessão nova.\n\nPedido original:\n${doDono("faz do melhor jeito")}\n</aviso-da-conversa>`);
  assert.deepEqual([trabalho.fala, trabalho.origem], ["Memória que lembra\nfaz do melhor jeito", "dono"]);
  const combinado = lerPedido("<aviso-da-conversa>\nTrabalho em segundo plano w5 «Resumo», combinado para depois de w1 «Logs», que terminou.\n\nPedido:\nEscreva o resumo.\n\nRelatório de w1:\nfeito\n</aviso-da-conversa>");
  assert.deepEqual([combinado.fala, combinado.origem], ["Resumo\nEscreva o resumo.", "agente"]);
  const consulta = lerPedido(`Instruções do Codex.\n\n--- mensagens novas ---\n\nO Claude te fez uma pergunta numa consulta entre vocês dois, fora da conversa principal.\n\nPergunta do Claude:\nqual a escala?\n\nÚltimas mensagens da conversa principal, para contexto (já foram lidas; não responda a elas):\n${doDono("1. sim")}`);
  assert.deepEqual([consulta.fala, consulta.origem, consulta.antes], ["qual a escala?", "agente", "1. sim"]);
  assert.deepEqual([lerPedido("<task-notification>\nfim\n</task-notification>").origem, lerPedido("<aviso-da-conversa>\nO turno anterior do trabalho em segundo plano w3 «Memória» terminou com erro.\n</aviso-da-conversa>").fala], ["sistema", "Memória"]);
});

test("a conversa recente sai do transcript do Claude e do Codex, sem saída de ferramenta nem texto de gancho", () => {
  const claude = path.join(ambiente.tmp, "claude.jsonl");
  escrever(claude, [
    { type: "user", message: { content: doDono("arruma a loja") } },
    { type: "attachment", attachment: { content: ["memoria/feedback/fiscal/x.md fiscal fiscal fiscal"] } },
    { type: "assistant", message: { content: [{ type: "text", text: "Vou abrir a loja." }, { type: "tool_use", name: "Bash", input: { command: "cd I:/Git/loja && npm test" } }] } },
    { type: "user", toolUseResult: {}, message: { content: [{ type: "tool_result", content: "fiscal fiscal fiscal" }] } },
    { type: "user", message: { content: doDono("pedido atual") } },
  ].map(item => JSON.stringify(item)).join("\n"));
  const lida = lerConversa(claude, "pedido atual");
  assert.equal(lida.recente, "arruma a loja\nVou abrir a loja.");
  const { principal, contas } = projetosCitados(lida.tudo, ["loja", "fiscal"], { loja: ["lojinha"] });
  assert.deepEqual([principal, contas.get("fiscal")], ["loja", 0]);
  const codex = path.join(ambiente.tmp, "codex.jsonl");
  escrever(codex, [
    { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "desenha a loja" }] } },
    { type: "response_item", payload: { type: "function_call", name: "shell", arguments: "{\"cmd\":\"ls loja\"}" } },
    { type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "Desenhei." }] } },
  ].map(item => JSON.stringify(item)).join("\n"));
  assert.equal(lerConversa(codex, "outro").recente, "desenha a loja\nDesenhei.");
  assert.deepEqual(lerConversa(path.join(ambiente.tmp, "nao-existe.jsonl")), { recente: "", tudo: "" });
});

test("o começo da sessão traz o título de toda regra geral do dono, da mais nova para a mais velha, sem a que foi substituída", () => {
  secaoGeral(ambiente.workspace, "feedback", "Responder em inglês nos avisos", "2026-11-02", 'Substituída por: "Responder sempre em português"\n\nPedido antigo do dono.');
  assert.deepEqual(lerEntradas(memoria()).filter(item => item.superseded_by).map(item => [item.name, item.superseded_by, item.description]), [["responder-em-ingles-nos-avisos", "responder-sempre-em-portugues", "Pedido antigo do dono."]]);
  const texto = sessionStart({ cwd: ambiente.workspace, session_id: "inicio" }).hookSpecificOutput.additionalContext;
  assert.match(texto, /Regras que o dono já deu e valem em qualquer trabalho[^\n]*: Dono indo dormir segue até o fim; Responder sempre em português\./);
  assert.ok(texto.length <= 9500);
});
