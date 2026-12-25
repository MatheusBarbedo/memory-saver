import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chaveDaMemoria, gravarTexto, hoje, pastaEstado } from "./estado.js";
import { lerEntradas } from "./memoria.js";
import { cosseno, vigente } from "./busca.js";
import { chaveDoTexto, textoCurto, trechosDe } from "./textos.js";

const RAIZ_FERRAMENTA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MEMORY_JS = path.join(RAIZ_FERRAMENTA, "memory.js");
const VETORIZADOR = path.join(RAIZ_FERRAMENTA, "src", "vetorizador.js");
export const MODELO = Object.freeze({
  nome: "bekko-embedding-v1-a25m",
  origem: "https://huggingface.co/hotchpotch/bekko-embedding-v1-a25m/resolve/44f0b8af0f487acd0ccf1a7cb7ae7a29a6dfc09c",
  arquivos: {
    "model.onnx": { caminho: "onnx/model.onnx", hash: "d676a3d4f769e63de4bf6778068761eced1721f29b1b6909e94b3f9544e2edd3" },
    "tokenizer.json": { caminho: "tokenizer.json", hash: "8bd47075711f75a143d1b78e01a41cc65c1c591b00d3cfeffc23db07adce1392" },
    "tokenizer_config.json": { caminho: "tokenizer_config.json", hash: "2ee40d1066ac855e1ea38ac422dbe1f3ddf84c9d415e79272adce569668f3de4" },
  },
});
const PRAZO_DA_FALA = 3500;
const PRAZO_DO_LOTE = 20 * 60 * 1000;
const TRAVA_VELHA = 20 * 60 * 1000;
const FIOS_DO_INDICE = 4;
const SEM_JANELA = { windowsHide: true };
const MUITO_PARECIDO = 0.7;

export const pastaDoModelo = () => process.env.MEMORY_SAVER_MODELO || path.join(RAIZ_FERRAMENTA, "modelos", MODELO.nome);
const vetorizador = () => process.env.MEMORY_SAVER_VETORIZADOR || VETORIZADOR;

export function faltaParaOSignificado() {
  if (process.env.MEMORY_SAVER_SIGNIFICADO === "0") return ["desligado por MEMORY_SAVER_SIGNIFICADO=0"];
  if (process.env.MEMORY_SAVER_VETORIZADOR) return [];
  const pacotes = ["onnxruntime-node", "@huggingface/tokenizers"].filter(nome => !fs.existsSync(path.join(RAIZ_FERRAMENTA, "node_modules", nome, "package.json"))).map(nome => `pacote ${nome}`);
  const arquivos = Object.keys(MODELO.arquivos).filter(nome => !fs.existsSync(path.join(pastaDoModelo(), nome))).map(nome => `modelo ${nome}`);
  return [...pacotes, ...arquivos];
}
export const significadoLigado = () => faltaParaOSignificado().length === 0;

function vetorizar(textos, { prazo, fios }) {
  const resultado = spawnSync(process.execPath, [vetorizador(), pastaDoModelo(), String(fios)], { input: JSON.stringify(textos), encoding: "utf8", timeout: prazo, maxBuffer: 1 << 30, ...SEM_JANELA });
  if (resultado.status !== 0) return null;
  try {
    return JSON.parse(resultado.stdout).map(texto => { const bytes = Buffer.from(texto, "base64"); return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)); });
  } catch {
    return null;
  }
}

export const vetorDaFala = fala => vetorizar([fala], { prazo: Number(process.env.MEMORY_SAVER_PRAZO) || PRAZO_DA_FALA, fios: 4 })?.[0] ?? null;

const arquivoVetores = memoriaDir => path.join(pastaEstado(), "vetores", `${chaveDaMemoria(memoriaDir)}.json`);
const arquivoTrava = memoriaDir => `${arquivoVetores(memoriaDir)}.trava`;

export function lerVetores(memoriaDir) {
  let guardados = null;
  try { guardados = JSON.parse(fs.readFileSync(arquivoVetores(memoriaDir), "utf8")); } catch {}
  if (guardados?.modelo !== MODELO.nome) return { tamanho: 0, pegar: () => null, tem: () => false, bruto: {} };
  const bruto = guardados.vetores ?? {};
  const abertos = new Map();
  return {
    tamanho: Object.keys(bruto).length,
    bruto,
    tem: chave => Object.hasOwn(bruto, chave),
    pegar(chave) {
      if (!Object.hasOwn(bruto, chave)) return null;
      if (!abertos.has(chave)) { const bytes = Buffer.from(bruto[chave], "base64"); abertos.set(chave, new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))); }
      return abertos.get(chave);
    },
  };
}

export const textosDaMemoria = entradas => new Map(entradas.filter(entrada => vigente(entrada, hoje())).flatMap(entrada => [textoCurto(entrada), ...trechosDe(entrada)]).map(texto => [chaveDoTexto(texto), texto]));
export const semVetor = (entradas, vetores) => [...textosDaMemoria(entradas)].filter(([chave]) => !vetores.tem(chave));

const vetorCurto = (entrada, vetores) => vetores.pegar(chaveDoTexto(textoCurto(entrada)));

export function parecidosCom(entrada, outras, vetores, vetor = vetorCurto(entrada, vetores)) {
  if (!vetor) return [];
  return outras.filter(outra => outra.id !== entrada.id).flatMap(outra => {
    const vizinho = vetorCurto(outra, vetores);
    const nota = vizinho ? cosseno(vetor, vizinho) : 0;
    return nota >= MUITO_PARECIDO ? [{ outra, nota }] : [];
  }).sort((a, b) => b.nota - a.nota);
}

function travar(memoriaDir) {
  const trava = arquivoTrava(memoriaDir);
  fs.mkdirSync(path.dirname(trava), { recursive: true });
  try {
    if (Date.now() - fs.statSync(trava).mtimeMs > TRAVA_VELHA) fs.rmSync(trava, { force: true });
  } catch {}
  try { fs.closeSync(fs.openSync(trava, "wx")); return () => fs.rmSync(trava, { force: true }); } catch { return null; }
}

export function indexarVetores(memoriaDir) {
  const falta = faltaParaOSignificado();
  if (falta.length) return { falta, novos: 0, total: 0 };
  const soltar = travar(memoriaDir);
  if (!soltar) return { ocupado: true, novos: 0, total: lerVetores(memoriaDir).tamanho };
  try {
    const textos = textosDaMemoria(lerEntradas(memoriaDir));
    const vetores = lerVetores(memoriaDir);
    const novos = [...textos].filter(([chave]) => !vetores.tem(chave));
    const calculados = novos.length ? vetorizar(novos.map(([, texto]) => texto), { prazo: PRAZO_DO_LOTE, fios: FIOS_DO_INDICE }) : [];
    if (!calculados) return { erro: "o modelo não respondeu", novos: 0, total: vetores.tamanho };
    const feitos = new Map(novos.map(([chave], i) => [chave, Buffer.from(calculados[i].buffer).toString("base64")]));
    const sobra = Object.keys(vetores.bruto).length + novos.length - textos.size;
    if (novos.length || sobra > 0) gravarTexto(arquivoVetores(memoriaDir), JSON.stringify({ modelo: MODELO.nome, vetores: Object.fromEntries([...textos.keys()].map(chave => [chave, vetores.bruto[chave] ?? feitos.get(chave)])) }));
    return { novos: novos.length, total: textos.size };
  } finally {
    soltar();
  }
}

export function indexarEmSegundoPlano(memoriaDir) {
  if (!significadoLigado()) return false;
  const filho = spawn(process.execPath, [MEMORY_JS, "significado", "indexar", path.dirname(memoriaDir)], { detached: true, stdio: "ignore", ...SEM_JANELA });
  filho.on("error", () => {});
  filho.unref();
  return true;
}
