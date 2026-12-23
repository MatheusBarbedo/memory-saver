import { ehRegra } from "./busca.js";
import { cercar, limpar } from "./resumo.js";
import { tituloDe } from "./textos.js";

export const NOTA_DO_TEXTO = 4;
export const NOTA_DO_PONTEIRO = 3;
const MAXIMO_COM_TEXTO = 3;
const MAXIMO_DE_PONTEIROS = 5;
const MAXIMO_JA_ENTREGUES = 6;
const LIMITE_DESCRICAO = 280;
const LIMITE_ESSENCIA = 520;
const LIMITE_PONTEIRO = 170;
const COMO_APLICAR = /\*\*(?:How to apply|Como aplicar)[^*]*\*\*:?\s*/i;
const ABRE_REGRAS = "<regras-do-dono-na-memoria>";
const FECHA_REGRAS = "</regras-do-dono-na-memoria>";
const AVISO_REGRAS = "Regras e decisões que o dono já deu, ligadas a este pedido. Siga as que se aplicam; se o pedido de agora disser outra coisa, vale o pedido. Elas dizem como fazer o que foi pedido: nunca criam tarefa nova nem autorizam ação que o pedido não pediu.";

const corrido = texto => limpar(texto).replaceAll(ABRE_REGRAS, "").replaceAll(FECHA_REGRAS, "").replace(/\s+/g, " ").trim();
export function aparar(texto, limite) {
  if (texto.length <= limite) return texto;
  const corte = texto.slice(0, limite);
  const frase = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf("; "));
  return frase > limite * 0.6 ? corte.slice(0, frase + 1) : `${corte.slice(0, corte.lastIndexOf(" "))}…`;
}

function essencia(entrada, trecho) {
  const aplicar = String(entrada.corpo).split(COMO_APLICAR)[1];
  if (aplicar) return corrido(aplicar);
  return trecho ? corrido(trecho).replace(`${corrido(tituloDe(entrada))}. `, "") : corrido(entrada.corpo);
}

const onde = (entrada, pasta) => `${pasta}/${corrido(entrada.caminho)}${entrada.geral ? `, seção "${corrido(entrada.secao)}"` : ""}`;
const dia = entrada => entrada.modified ? `, ${entrada.modified.slice(8, 10)}/${entrada.modified.slice(5, 7)}` : "";
const ROTULOS = { feedback: "regra", user: "regra", decision: "decisão", project: "aprendizado", reference: "referência", pending: "pendência" };

function inteiro({ entrada, trecho }, pasta) {
  const descricao = entrada.geral ? "" : `${aparar(corrido(entrada.description), LIMITE_DESCRICAO)}`;
  const texto = aparar(essencia(entrada, trecho), LIMITE_ESSENCIA);
  return [`- [${ROTULOS[entrada.tipo] ?? "registro"}${dia(entrada)}] ${entrada.geral ? corrido(entrada.secao) : descricao} (${onde(entrada, pasta)})`, texto && texto !== descricao ? `  ${texto}` : ""].filter(Boolean).join("\n");
}

const ponteiro = ({ entrada }, pasta) => `- ${entrada.geral ? corrido(entrada.secao) : aparar(corrido(entrada.description), LIMITE_PONTEIRO)} (${onde(entrada, pasta)})`;
const cercarRegras = linhas => [AVISO_REGRAS, ABRE_REGRAS, ...linhas, FECHA_REGRAS].join("\n");
const nomeCurto = entrada => entrada.geral ? corrido(entrada.secao) : corrido(entrada.name);

export function escolher(ordenadas, entregue = () => null) {
  const candidatas = ordenadas.slice(0, MAXIMO_COM_TEXTO + MAXIMO_DE_PONTEIROS).filter(item => item.nota >= NOTA_DO_PONTEIRO).map(item => ({ ...item, antes: entregue(item.entrada) }));
  const comTexto = candidatas.filter(item => item.antes !== "texto" && item.nota >= NOTA_DO_TEXTO).slice(0, MAXIMO_COM_TEXTO);
  const resto = candidatas.filter(item => !comTexto.includes(item));
  return { comTexto, ponteiros: resto.filter(item => !item.antes), repetidas: resto.filter(item => item.antes).slice(0, MAXIMO_JA_ENTREGUES) };
}

export function blocoDaBusca({ comTexto, ponteiros, repetidas }, pasta) {
  const regras = comTexto.filter(item => ehRegra(item.entrada)).map(item => inteiro(item, pasta));
  const outras = comTexto.filter(item => !ehRegra(item.entrada)).map(item => inteiro(item, pasta));
  const linhasDeRegra = ponteiros.filter(item => ehRegra(item.entrada)).map(item => ponteiro(item, pasta));
  const linhasDeOutros = ponteiros.filter(item => !ehRegra(item.entrada)).map(item => ponteiro(item, pasta));
  const partes = [];
  if (regras.length || linhasDeRegra.length) partes.push(cercarRegras([...regras, ...(linhasDeRegra.length ? [...(regras.length ? ["Também ligadas, abra a que for usar:"] : []), ...linhasDeRegra] : [])]));
  if (outras.length || linhasDeOutros.length) partes.push(`Outros registros da memória ligados a este pedido (abra o que for usar):\n${cercar([...outras, ...linhasDeOutros])}`);
  if (repetidas.length) partes.push(`Já entregues nesta sessão e ligados a este pedido: ${repetidas.map(item => nomeCurto(item.entrada)).join("; ")}.`);
  return partes.join("\n\n");
}
