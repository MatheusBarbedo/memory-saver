import crypto from "node:crypto";

const TAMANHO_DO_TRECHO = 700;
const LIMITE_CURTO = 900;
const MENOR_LINHA = 20;

const semHifen = texto => String(texto ?? "").replace(/[-_]+/g, " ");
const limpo = texto => String(texto ?? "")
  .replace(/```[\s\S]*?```/g, " ")
  .replace(/\[\[([^\]|#]+)[^\]]*\]\]/g, (_, nome) => semHifen(nome))
  .replace(/[*`#|]+/g, " ")
  .replace(/\s+/g, " ")
  .trim();

export const tituloDe = entrada => entrada.geral ? entrada.secao : semHifen(entrada.name);
export const textoCurto = entrada => `${tituloDe(entrada)}. ${limpo(entrada.description)}`.slice(0, LIMITE_CURTO);

export function trechosDe(entrada) {
  const titulo = tituloDe(entrada);
  const partes = String(entrada.corpo ?? "").split(/\r?\n/).map(limpo).filter(parte => parte.length > MENOR_LINHA)
    .flatMap(parte => parte.length <= TAMANHO_DO_TRECHO ? [parte] : parte.match(new RegExp(`[\\s\\S]{1,${TAMANHO_DO_TRECHO}}(?:\\s|$)`, "g")) ?? [parte.slice(0, TAMANHO_DO_TRECHO)]);
  const juntas = [];
  for (const parte of partes) {
    if (juntas.length && juntas.at(-1).length + parte.length + 1 <= TAMANHO_DO_TRECHO) juntas[juntas.length - 1] += ` ${parte}`;
    else juntas.push(parte);
  }
  return juntas.map(junta => `${titulo}. ${junta}`);
}

export const chaveDoTexto = texto => crypto.createHash("sha1").update(texto).digest("base64url").slice(0, 20);
