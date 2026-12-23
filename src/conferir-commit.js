import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gravarTexto, lerTexto } from "./estado.js";
import { LIMITE_ESTADO } from "./estados.js";
import { lerFrontmatter } from "./frontmatter.js";
import { LIMITE_FRENTE } from "./handoff.js";
import { PASTAS, README, validar } from "./memoria.js";
import { detectarSensivel } from "./sensivel.js";

const MEMORY_JS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "memory.js").split(path.sep).join("/");
const MARCA = "# memory-saver";
const SEGREDO_CERTO = new Set(["chave privada", "chave de API"]);

function git(raiz, ...argumentos) {
  const resultado = spawnSync("git", ["-C", raiz, "-c", "core.quotepath=false", ...argumentos], { encoding: "utf8", maxBuffer: 1 << 28, windowsHide: true });
  return resultado.status === 0 ? resultado.stdout : null;
}

const semCabecalho = texto => String(texto).replace(/^﻿/, "").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim();
const fechada = texto => /^situacao:\s*fechad/im.test(String(texto).match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "");

function cresceuDemais(nome, novo, antigo, limite, conserto) {
  const tamanho = semCabecalho(novo).length;
  if (tamanho <= limite || (antigo !== null && tamanho <= semCabecalho(antigo).length)) return null;
  return `${nome} tem ${tamanho} caracteres e só ${limite} chegam à próxima sessão; ${conserto}`;
}

export function problemasDoArquivo(relativo, novo, antigo = null) {
  if (novo.includes("\u0000")) return [`${relativo} está corrompido (bytes zerados): recupere com git show HEAD:${relativo} ou de um commit anterior`];
  const [pasta, ...resto] = relativo.split("/");
  const problemas = [];
  if (pasta === "handoff" && resto.length === 1 && !fechada(novo)) problemas.push(cresceuDemais(relativo, novo, antigo, LIMITE_FRENTE, "reescreva: tire o que já fechou e deixe o agora, o próximo passo e os cuidados"));
  if (pasta === "estado" && resto.length === 1) problemas.push(cresceuDemais(relativo, novo, antigo, LIMITE_ESTADO, `corte o que envelheceu (ou mova para ${relativo.replace(/\.md$/, "")}/<assunto>.md) antes de acrescentar; do tamanho em que já estava ele passa, maior não`));
  if (PASTAS.includes(pasta) && resto.length >= 2 && resto.at(-1) !== README) {
    const { dados, problemas: doFrontmatter } = lerFrontmatter(novo);
    const erros = validar(dados, doFrontmatter);
    if (erros.length) problemas.push(`${relativo} não chegaria a ninguém: ${erros.join("; ")}`);
  }
  const segredos = detectarSensivel(novo).filter(achado => SEGREDO_CERTO.has(achado.tipo));
  if (segredos.length) problemas.push(`${relativo} tem ${segredos.map(achado => `${achado.tipo} na linha ${achado.linha}`).join(", ")}: tire o valor e registre só onde ele fica`);
  return problemas.filter(Boolean);
}

export function conferirCommit(raiz) {
  const nomes = (git(raiz, "diff", "--cached", "--name-only", "--diff-filter=ACMR") ?? "").split("\n").map(nome => nome.trim()).filter(nome => nome.endsWith(".md"));
  return nomes.flatMap(nome => problemasDoArquivo(nome, git(raiz, "show", `:${nome}`) ?? "", git(raiz, "show", `HEAD:${nome}`)));
}

export function ligarTrava(memoriaDir) {
  const pasta = git(memoriaDir, "rev-parse", "--git-path", "hooks")?.trim();
  if (!pasta || path.resolve(memoriaDir) !== path.resolve(git(memoriaDir, "rev-parse", "--show-toplevel")?.trim() ?? "")) return { ligada: false, motivo: "a pasta memoria/ não é um repositório git próprio" };
  const arquivo = path.join(path.resolve(memoriaDir, pasta), "pre-commit");
  const atual = lerTexto(arquivo);
  if (atual !== null && !atual.includes(MARCA)) return { ligada: false, motivo: `já existe outro gancho em ${arquivo}` };
  gravarTexto(arquivo, `#!/bin/sh\n${MARCA}\nexec node "${MEMORY_JS}" conferir-commit\n`);
  fs.chmodSync(arquivo, 0o755);
  return { ligada: true, arquivo };
}
