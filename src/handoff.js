import fs from "node:fs";
import path from "node:path";
import { gravarJson, gravarTexto, lerJson, lerTexto, pastaEstado } from "./estado.js";
import { cercar, limpar } from "./resumo.js";
import { cortarPorLinha } from "./estados.js";

export const ARQUIVO_HANDOFF = "HANDOFF.md";
export const PASTA_HANDOFF = "handoff";
export const LIMITE_FRENTE = 3000;
const INICIO = "<!-- frentes: gerado pelo memory-saver, não escreva aqui -->";
const FIM = "<!-- fim das frentes -->";
const MAXIMO_LISTADAS = 8;
const DIAS_PARADA = 7;
const LIMITE_PASSO = 180;
const MODELO_ANTIGO = /^(# Handoff entre agentes|# Frentes abertas|Preencha ao trocar entre Claude e Codex\..*|## (Objetivo|Estado atual|Decisões e arquivos importantes|Tentativas que falharam|Próximo passo))\s*$/gm;

const normalizar = texto => String(texto).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const doisDigitos = numero => String(numero).padStart(2, "0");
const carimbo = data => `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}-${doisDigitos(data.getHours())}${doisDigitos(data.getMinutes())}`;
const quando = ms => { const d = new Date(ms); return `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)} ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`; };
const campo = (cabecalho, nome) => cabecalho.match(new RegExp(`^${nome}:[ \\t]*(.+)$`, "m"))?.[1].trim().replace(/^(["'])(.*)\1$/, "$2") ?? "";
const arquivoConversas = () => path.join(pastaEstado(), "frentes-por-conversa.json");

export function lerFrentes(memoriaDir) {
  const raiz = path.join(memoriaDir, PASTA_HANDOFF);
  if (!fs.existsSync(raiz)) return [];
  return fs.readdirSync(raiz, { withFileTypes: true }).filter(e => e.isFile() && e.name.endsWith(".md") && e.name !== "README.md").map(({ name }) => {
    const arquivo = path.join(raiz, name);
    const texto = fs.readFileSync(arquivo, "utf8").replace(/^\ufeff/, "");
    const bloco = texto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    const cabecalho = bloco?.[1] ?? "";
    const mexida = fs.statSync(arquivo).mtimeMs;
    const id = name.slice(0, -3);
    return {
      id,
      caminho: `${PASTA_HANDOFF}/${name}`,
      titulo: campo(cabecalho, "frente") || id,
      contexto: campo(cabecalho, "contexto") || null,
      termos: campo(cabecalho, "termos").split(",").map(termo => normalizar(termo.trim())).filter(Boolean),
      aberta: !/^fechad/i.test(campo(cabecalho, "situacao")),
      corpo: (bloco ? texto.slice(bloco[0].length) : texto).trim(),
      mexida,
      versao: `${PASTA_HANDOFF}/${name}@${mexida}`,
    };
  }).sort((a, b) => b.mexida - a.mexida || a.id.localeCompare(b.id));
}

const proximoPasso = frente => {
  const secao = frente.corpo.split(/^## /m).find(parte => /^pr[oó]ximo/i.test(parte));
  const linhas = (secao ? secao.split(/\r?\n/).slice(1) : frente.corpo.split(/\r?\n/).filter(linha => !linha.startsWith("#"))).map(linha => linha.trim()).filter(Boolean);
  const passo = (linhas[0] ?? "sem próximo passo escrito").replace(/^([-*]|\d+[.)])\s+/, "").replace(/\s+/g, " ");
  return passo.length > LIMITE_PASSO ? `${passo.slice(0, passo.lastIndexOf(" ", LIMITE_PASSO))}…` : passo;
};

const linhaDaFrente = (frente, agora) => {
  const dias = Math.floor((agora - frente.mexida) / 86400000);
  return `- ${frente.titulo} (${frente.caminho}), ${dias >= DIAS_PARADA ? `parada há ${dias} dias` : `mexida em ${quando(frente.mexida)}`}. Próximo: ${proximoPasso(frente)}`;
};

export function gerarHandoff(frentes, agora = Date.now()) {
  const abertas = frentes.filter(frente => frente.aberta);
  return [
    "# Frentes abertas",
    "",
    INICIO,
    `Cada frente de trabalho tem um arquivo curto em \`${PASTA_HANDOFF}/<frente>.md\`, com até ${LIMITE_FRENTE} caracteres, que chega inteiro a quem trabalha nela. Reescreva o arquivo da sua frente a cada etapa; não empilhe blocos nem escreva aqui. Formato em COMO-USAR.md.`,
    "",
    ...(abertas.length ? abertas.map(frente => linhaDaFrente(frente, agora)) : ["Nenhuma frente aberta."]),
    FIM,
    "",
  ].join("\n");
}

const escritoAMao = texto => {
  const inicio = texto.indexOf(INICIO);
  const fim = texto.indexOf(FIM);
  const fora = inicio >= 0 && fim > inicio ? `${texto.slice(0, inicio)}\n${texto.slice(fim + FIM.length)}` : texto;
  return fora.replace(MODELO_ANTIGO, "").trim() ? fora.replace(/^# (Handoff entre agentes|Frentes abertas)[ \t]*$/m, "").trim() : "";
};

export function sincronizarHandoff(memoriaDir, agora = new Date()) {
  const arquivo = path.join(memoriaDir, ARQUIVO_HANDOFF);
  const atual = lerTexto(arquivo);
  const solto = atual === null ? "" : escritoAMao(atual.replace(/\r\n/g, "\n"));
  let movido = null;
  if (solto) {
    const titulo = (solto.split("\n").find(linha => linha.trim()) ?? "").replace(/^#+\s*/, "").replace(/["\\]/g, "").slice(0, 90);
    movido = `${PASTA_HANDOFF}/avulso-${carimbo(agora)}.md`;
    const destino = path.join(memoriaDir, movido);
    const anterior = lerTexto(destino);
    gravarTexto(destino, anterior ? `${anterior.trimEnd()}\n\n${solto}\n` : `---\nfrente: "${titulo}"\nsituacao: aberta\n---\n\n${solto}\n`);
  }
  const frentes = lerFrentes(memoriaDir);
  if (atual !== null || frentes.length) {
    const texto = gerarHandoff(frentes, agora.getTime());
    if (texto !== atual?.replace(/\r\n/g, "\n")) gravarTexto(arquivo, texto);
  }
  return { frentes, movido };
}

export function ligarConversa(frente, conversa) {
  if (!conversa) return;
  const mapa = lerJson(arquivoConversas(), {});
  if (mapa[frente] === conversa) return;
  gravarJson(arquivoConversas(), { ...mapa, [frente]: conversa });
}

export function blocoDaFrente(frente, pasta) {
  return `Handoff da frente "${limpar(frente.titulo)}" (${pasta}/${frente.caminho}): estado temporário, confirme antes de agir. Reescreva esse arquivo ao fechar cada etapa.\n` +
    cercar([cortarPorLinha(limpar(frente.corpo), LIMITE_FRENTE, `frente cortada, leia ${pasta}/${frente.caminho}`)]);
}

const conversaDe = chave => String(chave ?? "").split("/")[0];

function frenteDaVez(abertas, { aberto, conversa }) {
  const donos = conversa ? lerJson(arquivoConversas(), {}) : {};
  const daConversa = abertas.filter(frente => conversa && conversaDe(donos[frente.id]) === conversaDe(conversa));
  const minha = daConversa.find(frente => donos[frente.id] === conversa)
    ?? (daConversa.length === 1 ? daConversa[0] : null)
    ?? abertas.find(frente => aberto && frente.contexto === aberto)
    ?? (abertas.length === 1 ? abertas[0] : null);
  return { minha, outras: [...daConversa, ...abertas.filter(frente => !daConversa.includes(frente))].filter(frente => frente !== minha) };
}

export function contextoDoHandoff(memoriaDir, { pasta, aberto = null, conversa = null } = {}) {
  const abertas = sincronizarHandoff(memoriaDir).frentes.filter(frente => frente.aberta);
  if (!abertas.length) return { texto: null, entregues: [] };
  const { minha, outras } = frenteDaVez(abertas, { aberto, conversa });
  const agora = Date.now();
  const partes = [];
  if (minha) partes.push(blocoDaFrente(minha, pasta));
  if (outras.length) partes.push(`${minha ? "Outras frentes" : "Frentes"} abertas (handoff entre sessões e agentes; abra a sua antes de seguir):\n` + cercar(outras.slice(0, MAXIMO_LISTADAS).map(frente => limpar(linhaDaFrente(frente, agora))).concat(outras.length > MAXIMO_LISTADAS ? [`e mais ${outras.length - MAXIMO_LISTADAS} em ${pasta}/${ARQUIVO_HANDOFF}`] : [])));
  return { texto: partes.join("\n\n"), entregues: minha ? [minha] : [] };
}

export const frentesCitadas = (prompt, frentes) => {
  const texto = normalizar(prompt);
  return frentes.filter(frente => frente.aberta && frente.termos.some(termo => new RegExp(`(^|[^\\p{L}\\p{N}])${termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}\\p{N}]|$)`, "u").test(texto)));
};

const mesmo = (a, b) => a.toLowerCase() === b.toLowerCase();
const ehArquivoGeral = relativo => mesmo(relativo, ARQUIVO_HANDOFF);
export const ehHandoff = relativo => ehArquivoGeral(relativo) || new RegExp(`^${PASTA_HANDOFF}/[^/]+\\.md$`, "i").test(relativo);

export function avisoDaEscrita(memoriaDir, relativo, conversa) {
  if (ehArquivoGeral(relativo)) {
    const { movido } = sincronizarHandoff(memoriaDir);
    return movido ? `${ARQUIVO_HANDOFF} é gerado: movi o que você escreveu para ${movido}. Junte ao arquivo da sua frente em ${PASTA_HANDOFF}/<frente>.md (até ${LIMITE_FRENTE} caracteres) e apague o avulso` : null;
  }
  const frente = sincronizarHandoff(memoriaDir).frentes.find(item => mesmo(item.caminho, relativo));
  if (!frente) return null;
  ligarConversa(frente.id, conversa);
  return frente.aberta && frente.corpo.length > LIMITE_FRENTE ? `a frente ${relativo} tem ${frente.corpo.length} caracteres e só ${LIMITE_FRENTE} chegam à próxima sessão: tire agora o que já fechou e deixe o estado de hoje, o próximo passo e os cuidados que ainda valem` : null;
}
