import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { gravarTexto, lerTexto } from "./estado.js";
import { ativa, lerEntradas } from "./memoria.js";

const CODIGO = /`([^`\n]{3,200})`/g;
const LINHA_CITADA = /:\d+(?:-\d+)?$/;
const ARQUIVO = /^[\w.@-]+(?:\/[\w.@-]+)+\.[a-z0-9]{1,5}$/i;

export const arquivosCitados = texto => [...new Set([...String(texto).matchAll(CODIGO)]
  .flatMap(([, trecho]) => trecho.split(/[\s,;]+/))
  .map(pedaco => pedaco.replace(LINHA_CITADA, "").replace(/[.)]+$/, ""))
  .filter(pedaco => ARQUIVO.test(pedaco)))];

function repositorioDe(entrada, workspace) {
  if (!entrada.contexto) return null;
  const raiz = path.join(workspace, entrada.contexto);
  return fs.existsSync(path.join(raiz, ".git")) ? raiz : null;
}

function historicoDosNomes(raiz) {
  const { status, stdout } = spawnSync("git", ["-C", raiz, "-c", "core.quotepath=false", "log", "--reverse", "--format=", "--name-status", "--diff-filter=RD", "-M40%"], { encoding: "utf8", maxBuffer: 1 << 29, windowsHide: true });
  const foi = new Map();
  for (const linha of (status === 0 ? stdout : "").split("\n")) {
    const [tipo, antes, depois = null] = linha.split("\t");
    if (antes) foi.set(antes, tipo.startsWith("R") ? depois : foi.get(antes) ?? null);
  }
  return foi;
}

function lugarDeHoje(arquivo, foi, raiz) {
  const vistos = new Set();
  let atual = arquivo;
  while (foi.get(atual) && !vistos.has(atual)) {
    vistos.add(atual);
    atual = foi.get(atual);
  }
  return atual !== arquivo && fs.existsSync(path.join(raiz, atual)) ? atual : null;
}

// Só acusa arquivo que o repositório do contexto já teve: citação de outro repositório, modelo de nome e caminho relativo a uma subpasta ficam de fora.
export function conferirCitados(memoriaDir, dataHoje) {
  const workspace = path.dirname(memoriaDir);
  const historicos = new Map();
  return lerEntradas(memoriaDir).filter(entrada => ativa(entrada, dataHoje)).flatMap(entrada => {
    const raiz = repositorioDe(entrada, workspace);
    const sumiram = raiz ? arquivosCitados(`${entrada.description}\n${entrada.corpo}`).filter(arquivo => !fs.existsSync(path.join(raiz, arquivo))) : [];
    if (!sumiram.length) return [];
    if (!historicos.has(raiz)) historicos.set(raiz, historicoDosNomes(raiz));
    const foi = historicos.get(raiz);
    return sumiram.filter(era => foi.has(era)).map(era => ({ id: entrada.id, caminho: entrada.caminho, era, virou: lugarDeHoje(era, foi, raiz) })).filter(({ era, virou }) => !virou?.endsWith(`/${era}`));
  });
}

const literal = texto => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function corrigirCitados(memoriaDir, achados) {
  const porRegistro = Map.groupBy(achados.filter(achado => achado.virou), achado => achado.caminho);
  for (const [caminho, lista] of porRegistro) {
    const arquivo = path.join(memoriaDir, caminho);
    const antes = lerTexto(arquivo);
    gravarTexto(arquivo, lista.reduce((texto, { era, virou }) => texto.replace(new RegExp(`(?<![\\w./-])${literal(era)}(?![\\w/-]|\\.\\w)`, "g"), () => virou), antes));
  }
  return [...porRegistro.keys()];
}
