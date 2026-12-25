import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { gravarTexto, lerTexto } from "./estado.js";
import { ativa, lerEntradas } from "./memoria.js";

const CODIGO = /`([^`\n]{3,200})`/g;
const LINHA_CITADA = /:\d+(?:-\d+)?$/;
const ARQUIVO = /^[\p{L}\p{N}_.@-]+(?:\/[\p{L}\p{N}_.@-]+)+\.[a-z0-9]{1,5}$/iu;

export const arquivosCitados = texto => [...new Set([...String(texto).matchAll(CODIGO)]
  .flatMap(([, trecho]) => trecho.split(/[\s,;]+/))
  .map(pedaco => pedaco.replace(LINHA_CITADA, "").replace(/[.)]+$/, ""))
  .filter(pedaco => ARQUIVO.test(pedaco)))];

function repositorioDe(entrada, workspace) {
  if (!entrada.contexto) return null;
  const raiz = path.join(workspace, entrada.contexto);
  return fs.existsSync(path.join(raiz, ".git")) ? raiz : null;
}

// Lê o log na ordem do tempo: o nome que foi apagado e nasceu de novo com outro conteúdo não arrasta quem vinha do antigo.
function ondeEstaoHoje(raiz) {
  const { status, stdout } = spawnSync("git", ["-C", raiz, "-c", "core.quotepath=false", "log", "--reverse", "--format=", "--name-status", "--diff-filter=RD", "-M40%"], { encoding: "utf8", maxBuffer: 1 << 29, windowsHide: true });
  const lugar = new Map();
  const nomesEm = new Map();
  for (const linha of (status === 0 ? stdout : "").split("\n")) {
    const [tipo, antes, depois] = linha.split("\t");
    if (!antes) continue;
    const nomes = new Set([...(nomesEm.get(antes) ?? []), antes]);
    nomesEm.delete(antes);
    for (const nome of nomes) lugar.set(nome, depois ?? null);
    if (tipo.startsWith("R")) nomesEm.set(depois, nomes);
  }
  return lugar;
}

// Só acusa arquivo que o repositório do contexto já teve: citação de outro repositório, modelo de nome e caminho relativo a uma subpasta ficam de fora.
export function conferirCitados(memoriaDir, dataHoje) {
  const workspace = path.dirname(memoriaDir);
  const lugares = new Map();
  return lerEntradas(memoriaDir).filter(entrada => ativa(entrada, dataHoje)).flatMap(entrada => {
    const raiz = repositorioDe(entrada, workspace);
    const sumiram = raiz ? arquivosCitados(`${entrada.description}\n${entrada.corpo}`).filter(arquivo => !fs.existsSync(path.join(raiz, arquivo))) : [];
    if (!sumiram.length) return [];
    if (!lugares.has(raiz)) lugares.set(raiz, ondeEstaoHoje(raiz));
    const lugar = lugares.get(raiz);
    return sumiram.filter(era => lugar.has(era)).map(era => {
      const virou = lugar.get(era);
      return { id: entrada.id, caminho: entrada.caminho, era, virou: virou && fs.existsSync(path.join(raiz, virou)) ? virou : null };
    }).filter(({ era, virou }) => !virou?.endsWith(`/${era}`));
  });
}

const literal = texto => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A linha que já diz o lugar novo conta a mudança, e `<commit>:arquivo` é o nome daquele commit: ficam como estão. O número da linha antiga sai.
const trocarNaLinha = (linha, { era, virou }) => linha.includes(virou) ? linha
  : linha.replace(new RegExp(`(?<![\\p{L}\\p{N}_./:@-])${literal(era)}(?![\\p{L}\\p{N}_/-]|\\.[\\p{L}\\p{N}_])(?::\\d+(?:-\\d+)?)?`, "gu"), () => virou);

export function corrigirCitados(memoriaDir, achados) {
  const porRegistro = Map.groupBy(achados.filter(achado => achado.virou), achado => achado.caminho);
  return [...porRegistro].filter(([caminho, lista]) => {
    const arquivo = path.join(memoriaDir, caminho);
    const antes = lerTexto(arquivo);
    const depois = antes.split("\n").map(linha => lista.reduce(trocarNaLinha, linha)).join("\n");
    if (depois !== antes) gravarTexto(arquivo, depois);
    return depois !== antes;
  }).map(([caminho]) => caminho);
}
