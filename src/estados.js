import fs from "node:fs";
import path from "node:path";
import { gravarJson, lerJson, pastaEstado } from "./estado.js";
import { cercar, limpar } from "./resumo.js";
import { termos } from "./casamento.js";

export const PASTA_ESTADO = "estado";
export const TETO_HOOK = 9500;
export const LIMITE_ESTADO = 7000;
const MAXIMO_SESSOES = 200;

const normalizar = texto => String(texto).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function lerEstados(memoriaDir) {
  const raiz = path.join(memoriaDir, PASTA_ESTADO);
  if (!fs.existsSync(raiz)) return [];
  return fs.readdirSync(raiz).filter(nome => nome.endsWith(".md") && nome !== "README.md").sort().map(nome => {
    const arquivo = path.join(raiz, nome);
    const texto = fs.readFileSync(arquivo, "utf8").replace(/^﻿/, "");
    const cabecalho = texto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    const termos = (cabecalho?.[1].match(/^termos:\s*(.+)$/m)?.[1] ?? "").split(",").map(termo => normalizar(termo.trim())).filter(Boolean);
    const corpo = (cabecalho ? texto.slice(cabecalho[0].length) : texto).trim();
    return { contexto: nome.slice(0, -3), termos, corpo, caminho: `${PASTA_ESTADO}/${nome}`, versao: `${PASTA_ESTADO}/${nome}@${fs.statSync(arquivo).mtimeMs}` };
  });
}

export const citaEstado = (prompt, estado) => {
  const texto = normalizar(prompt);
  return estado.termos.some(termo => new RegExp(`(^|[^\\p{L}\\p{N}])${termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}\\p{N}]|$)`, "u").test(texto));
};

export function cortarPorLinha(texto, limite, aviso) {
  if (texto.length <= limite) return texto;
  const linhas = texto.split("\n");
  const cabem = [];
  let tamanho = 0;
  for (const linha of linhas) {
    if (tamanho + linha.length + 1 > limite) break;
    cabem.push(linha);
    tamanho += linha.length + 1;
  }
  return `${cabem.join("\n")}\n[${aviso}: ${linhas.length - cabem.length} linhas fora]`;
}

const LINHAS_DO_PEDIDO = 8;
const LINHA_RESUMIDA = 160;
const SEMPRE_CHEGA = /^## (objetivo|antes de agir)/i;
const ESTRUTURA = /^(#|\|[\s|:-]+\|\s*$)/;

export function recorteDoEstado(corpo, limite, pedido = "", aviso = "") {
  if (corpo.length <= limite) return corpo;
  const linhas = corpo.split("\n");
  const procurados = new Set(termos(pedido));
  const daLinha = linhas.map(linha => new Set(termos(linha)));
  const raridade = termo => Math.log(1 + linhas.length / (1 + daLinha.filter(conjunto => conjunto.has(termo)).length));
  let secao = "";
  const fichas = linhas.map((linha, posicao) => {
    if (linha.startsWith("## ")) secao = linha;
    const fixa = SEMPRE_CHEGA.test(secao) || ESTRUTURA.test(linha) || !linha.trim() || /^\|[\s|:-]+\|\s*$/.test(linhas[posicao + 1] ?? "");
    return { linha, posicao, fixa, pontos: fixa ? 0 : [...procurados].filter(termo => daLinha[posicao].has(termo)).reduce((soma, termo) => soma + raridade(termo), 0) };
  });
  const cabem = new Map(fichas.filter(ficha => ficha.fixa).map(ficha => [ficha.posicao, ficha.linha]));
  let sobra = limite - [...cabem.values()].reduce((soma, linha) => soma + linha.length + 1, 0);
  const encaixar = (ficha, texto) => {
    if (texto.length + 1 > sobra) return;
    cabem.set(ficha.posicao, texto);
    sobra -= texto.length + 1;
  };
  const soltas = fichas.filter(ficha => !ficha.fixa);
  for (const ficha of soltas.filter(item => item.pontos > 0).sort((a, b) => b.pontos - a.pontos || a.posicao - b.posicao).slice(0, LINHAS_DO_PEDIDO)) encaixar(ficha, ficha.linha);
  for (const ficha of soltas) if (!cabem.has(ficha.posicao)) encaixar(ficha, ficha.linha.length > LINHA_RESUMIDA ? `${ficha.linha.slice(0, LINHA_RESUMIDA)}…` : ficha.linha);
  return `${linhas.map((_, posicao) => cabem.get(posicao)).filter(linha => linha !== undefined).join("\n")}\n[${aviso}: ${linhas.length - cabem.size} linhas fora e as terminadas em … resumidas]`;
}

export const caminhosMortos = corpo =>
  [...new Set([...corpo.matchAll(/`([A-Za-z]:[\\/][^`*?<>|{}…\r\n]+)`/g)].map(achado => achado[1].trim()))].filter(caminho => !fs.existsSync(caminho));

export function blocoDoEstado(estado, pasta, pedido = "", limite = LIMITE_ESTADO) {
  const recorte = recorteDoEstado(limpar(estado.corpo), limite, pedido, `estado cortado, leia ${pasta}/${estado.caminho}`);
  const mortos = caminhosMortos(recorte);
  const atencao = mortos.length ? `\nAtenção: caminhos citados no estado que não existem mais (confira e corrija a linha): ${mortos.map(limpar).join("; ")}` : "";
  return `Estado do projeto ${limpar(estado.contexto)} (${pasta}/${estado.caminho}): o que já existe e funciona. Antes de planejar, diga o que vai reaproveitar daqui e faça só o que falta; se o pedido do dono mostrar que uma linha está velha ou faltando, corrija a linha no arquivo.${atencao}\n` +
    cercar([recorte]);
}

const arquivoSessoes = () => path.join(pastaEstado(), "estados-injetados.json");

export function esquecerSessao(sessao) {
  if (!sessao) return;
  const arquivo = arquivoSessoes();
  const sessoes = lerJson(arquivo, {});
  if (!(sessao in sessoes)) return;
  delete sessoes[sessao];
  gravarJson(arquivo, sessoes);
}

export const jaInjetado = (sessao, versao) => Boolean(sessao) && (lerJson(arquivoSessoes(), {})[sessao] ?? []).includes(versao);

export function marcarInjetado(sessao, ...versoes) {
  if (!sessao) return true;
  const arquivo = arquivoSessoes();
  const sessoes = lerJson(arquivo, {});
  const ja = sessoes[sessao] ?? [];
  const novas = versoes.filter(versao => !ja.includes(versao));
  if (!novas.length) return false;
  sessoes[sessao] = [...ja, ...novas];
  const chaves = Object.keys(sessoes);
  for (const chave of chaves.slice(0, Math.max(0, chaves.length - MAXIMO_SESSOES))) delete sessoes[chave];
  gravarJson(arquivo, sessoes);
  return true;
}
