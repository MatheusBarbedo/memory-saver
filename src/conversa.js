import fs from "node:fs";
import { lerPedido } from "./fala.js";

const CAUDA = 384 * 1024;
const LIMITE_AGENTE = 700;
const LIMITE_DONO = 400;
const MINIMO_DE_CITACOES = 6;
const PESO_DO_NOME = 3;
const RUIDO = /trabalho-cli\.mjs|memory-saver-data|MEMORY_SAVER_\w+/g;

function linhasDaCauda(arquivo) {
  const descritor = fs.openSync(arquivo, "r");
  try {
    const tamanho = fs.fstatSync(descritor).size;
    const inicio = Math.max(0, tamanho - CAUDA);
    const buffer = Buffer.alloc(tamanho - inicio);
    fs.readSync(descritor, buffer, 0, buffer.length, inicio);
    const linhas = buffer.toString("utf8").split(/\r?\n/);
    return inicio > 0 ? linhas.slice(1) : linhas;
  } finally {
    fs.closeSync(descritor);
  }
}

const partes = conteudo => typeof conteudo === "string" ? [{ type: "text", text: conteudo }] : Array.isArray(conteudo) ? conteudo : [];
const textoDe = lista => lista.filter(item => typeof item?.text === "string").map(item => item.text).join("\n");

function lerLinha(item) {
  if (item?.isSidechain || item?.isMeta) return null;
  if (item?.type === "user" && !item.toolUseResult) {
    const { origem, fala } = lerPedido(textoDe(partes(item.message?.content)));
    return origem === "dono" && fala ? { quem: "dono", texto: fala } : null;
  }
  if (item?.type === "assistant") {
    const lista = partes(item.message?.content);
    return { quem: "agente", texto: textoDe(lista), acoes: lista.filter(parte => parte?.type === "tool_use").map(parte => JSON.stringify(parte.input ?? "")).join("\n") };
  }
  const carga = item?.type === "response_item" ? item.payload : null;
  if (carga?.type === "message" && carga.role === "assistant") return { quem: "agente", texto: textoDe(partes(carga.content)), acoes: "" };
  if (carga?.type === "message" && carga.role === "user") {
    const { origem, fala } = lerPedido(textoDe(partes(carga.content)));
    return origem === "dono" && fala ? { quem: "dono", texto: fala } : null;
  }
  if (carga && /_call$/.test(carga.type ?? "")) return { quem: "agente", texto: "", acoes: String(carga.arguments ?? carga.input ?? JSON.stringify(carga.action ?? "")) };
  return null;
}

const SEM_CONVERSA = Object.freeze({ recente: "", tudo: "" });

export function lerConversa(arquivo, falaAtual = "") {
  if (typeof arquivo !== "string" || !arquivo || !fs.existsSync(arquivo)) return SEM_CONVERSA;
  try {
    const itens = linhasDaCauda(arquivo).map(linha => { try { return lerLinha(JSON.parse(linha)); } catch { return null; } }).filter(Boolean);
    const agente = itens.findLast(item => item.quem === "agente" && item.texto.trim())?.texto ?? "";
    const dono = itens.findLast(item => item.quem === "dono" && item.texto !== falaAtual)?.texto ?? "";
    return { recente: [dono.slice(0, LIMITE_DONO), agente.slice(0, LIMITE_AGENTE)].filter(Boolean).join("\n"), tudo: itens.map(item => `${item.texto}\n${item.acoes ?? ""}`).join("\n") };
  } catch {
    return SEM_CONVERSA;
  }
}

const literal = termo => termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function projetosCitados(texto, contextos, apelidos = {}) {
  const limpo = String(texto).replace(RUIDO, " ").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const vezes = nomes => nomes.length ? (limpo.match(new RegExp(`(?<![\\p{L}\\p{N}])(?:${nomes.map(literal).join("|")})(?![\\p{L}\\p{N}])`, "gu")) ?? []).length : 0;
  const contas = new Map(contextos.map(contexto => [contexto, PESO_DO_NOME * vezes([contexto]) + vezes((apelidos[contexto] ?? []).filter(apelido => apelido && apelido !== contexto))]));
  const maior = Math.max(0, ...contas.values());
  return { contas, maior, principal: maior >= MINIMO_DE_CITACOES ? [...contas].sort((a, b) => b[1] - a[1])[0][0] : null };
}
