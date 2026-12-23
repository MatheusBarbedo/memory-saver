import fs from "node:fs";
import path from "node:path";

const LIMITE_DE_TOKENS = 512;
const LOTE = 16;

export async function abrirTokenizador(pasta) {
  const { Tokenizer } = await import("@huggingface/tokenizers");
  const json = arquivo => JSON.parse(fs.readFileSync(path.join(pasta, arquivo), "utf8"));
  const tokenizador = new Tokenizer(json("tokenizer.json"), json("tokenizer_config.json"));
  return texto => {
    const { ids } = tokenizador.encode(texto);
    return ids.length > LIMITE_DE_TOKENS ? [...ids.slice(0, LIMITE_DE_TOKENS - 1), ids.at(-1)] : ids;
  };
}

export async function abrirSessao(pasta, fios = 4) {
  const modulo = await import("onnxruntime-node");
  const ort = modulo.default ?? modulo;
  const sessao = await ort.InferenceSession.create(path.join(pasta, "model.onnx"), { intraOpNumThreads: fios, interOpNumThreads: 1 });
  return { sessao, Tensor: ort.Tensor };
}

async function calcularLote({ sessao, Tensor }, listas) {
  const largura = Math.max(...listas.map(lista => lista.length));
  const ids = new BigInt64Array(listas.length * largura);
  const mascara = new BigInt64Array(listas.length * largura);
  listas.forEach((lista, i) => lista.forEach((id, j) => { ids[i * largura + j] = BigInt(id); mascara[i * largura + j] = 1n; }));
  const forma = [listas.length, largura];
  const saida = await sessao.run({ input_ids: new Tensor("int64", ids, forma), attention_mask: new Tensor("int64", mascara, forma) });
  const { data, dims: [, , dimensao] } = saida[sessao.outputNames[0]];
  return listas.map((lista, i) => {
    const vetor = new Float32Array(dimensao);
    for (let j = 0; j < lista.length; j++) for (let k = 0; k < dimensao; k++) vetor[k] += data[(i * largura + j) * dimensao + k];
    const norma = Math.hypot(...vetor) || 1;
    return vetor.map(valor => valor / norma);
  });
}

export async function embutir(modelo, listas) {
  const ordem = listas.map((_, i) => i).sort((a, b) => listas[a].length - listas[b].length);
  const saida = new Array(listas.length);
  for (let i = 0; i < ordem.length; i += LOTE) {
    const parte = ordem.slice(i, i + LOTE);
    const vetores = await calcularLote(modelo, parte.map(posicao => listas[posicao]));
    parte.forEach((posicao, j) => { saida[posicao] = vetores[j]; });
  }
  return saida;
}

export async function abrirModelo(pasta, { fios = 4 } = {}) {
  const [tokenizar, modelo] = [await abrirTokenizador(pasta), await abrirSessao(pasta, fios)];
  return textos => embutir(modelo, textos.map(tokenizar));
}
