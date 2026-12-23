import fs from "node:fs";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { abrirSessao, abrirTokenizador, embutir } from "./modelo.js";

if (isMainThread) {
  const [pasta, fios] = process.argv.slice(2);
  const ajudante = new Worker(fileURLToPath(import.meta.url), { workerData: { pasta } });
  const respostas = new Map();
  let proxima = 0;
  ajudante.on("message", ({ id, listas }) => { respostas.get(id)(listas); respostas.delete(id); });
  ajudante.on("error", erro => { process.stderr.write(String(erro?.message ?? erro)); process.exit(1); });
  const tokens = textos => new Promise(resolver => { respostas.set(++proxima, resolver); ajudante.postMessage({ id: proxima, textos }); });
  const textos = JSON.parse(fs.readFileSync(0, "utf8"));
  const pronta = tokens(textos);
  const sessao = await abrirSessao(pasta, Number(fios) || 4);
  const vetores = await embutir(sessao, await pronta);
  process.stdout.write(JSON.stringify(vetores.map(vetor => Buffer.from(vetor.buffer).toString("base64"))), () => process.exit(0));
} else {
  const tokenizar = await abrirTokenizador(workerData.pasta);
  parentPort.on("message", ({ id, textos }) => parentPort.postMessage({ id, listas: textos.map(tokenizar) }));
}
