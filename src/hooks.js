import fs from "node:fs";
import path from "node:path";
import { hoje, normalizarCaminho, registrarInjecao } from "./estado.js";
import { acharMemoriaConfiavel, contextoAberto, lerEntradas, PASTA, PASTAS } from "./memoria.js";
import { atualizarIndice } from "./indice.js";
import { casar } from "./casamento.js";
import { cercar, limpar, montarResumo, orcamentoDoResumo } from "./resumo.js";
import { detectarSensivel } from "./sensivel.js";
import { graphifyLigado, refazerMapaEmSegundoPlano } from "./mapa.js";
import { avisoDaEscrita, blocoDaFrente, contextoDoHandoff, ehHandoff, frentesCitadas, sincronizarHandoff } from "./handoff.js";
import { avisoDeContexto } from "./contexto.js";
import { blocoDoEstado, citaEstado, cortarPorLinha, esquecerSessao, LIMITE_ESTADO, lerEstados, marcarInjetado, PASTA_ESTADO, TETO_HOOK } from "./estados.js";

const paraBarra = caminho => caminho.split(path.sep).join("/");
const conversaAtual = () => process.env.CONVERSA_ID || null;
const contexto = (evento, texto) => ({ hookSpecificOutput: { hookEventName: evento, additionalContext: texto } });

export function sessionStart(entrada) {
  const cwd = entrada.cwd ?? process.cwd();
  const memoriaDir = acharMemoriaConfiavel(cwd);
  if (!memoriaDir) return null;
  const { entradas } = atualizarIndice(memoriaDir);
  const pasta = paraBarra(path.relative(cwd, memoriaDir)) || PASTA;
  const aberto = contextoAberto(cwd);
  if (entrada.source === "compact" || entrada.source === "clear") esquecerSessao(entrada.session_id);
  const { texto: handoff, entregues } = contextoDoHandoff(memoriaDir, { pasta, aberto, conversa: conversaAtual() });
  entregues.forEach(frente => marcarInjetado(entrada.session_id, frente.versao));
  const estados = lerEstados(memoriaDir).filter(estado => estado.contexto === aberto && marcarInjetado(entrada.session_id, estado.versao)).map(estado => blocoDoEstado(estado, pasta));
  const blocosExtras = [handoff, ...estados].filter(Boolean);
  const sobra = TETO_HOOK - blocosExtras.join("\n\n").length - 2;
  const resumo = sobra > 0 ? montarResumo(entradas, { pasta, contexto: aberto, dataHoje: hoje(), orcamento: Math.min(orcamentoDoResumo(), sobra) }) : "";
  return contexto("SessionStart", cortarPorLinha([resumo, ...blocosExtras].filter(Boolean).join("\n\n"), TETO_HOOK, "contexto cortado no teto do hook"));
}

export function userPromptSubmit(entrada) {
  if (!entrada.prompt) return null;
  const cwd = entrada.cwd ?? process.cwd();
  const memoriaDir = acharMemoriaConfiavel(cwd);
  if (!memoriaDir) return null;
  const aviso = avisoDeContexto(entrada);
  const responder = blocos => {
    if (!aviso && !blocos.length) return null;
    const corpo = blocos.length ? cortarPorLinha(blocos.join("\n\n"), TETO_HOOK - (aviso ? aviso.length + 2 : 0), "contexto cortado no teto do hook") : "";
    return contexto("UserPromptSubmit", [aviso, corpo].filter(Boolean).join("\n\n"));
  };
  const achadas = casar(entrada.prompt, lerEntradas(memoriaDir), { contexto: contextoAberto(cwd), dataHoje: hoje() });
  const pasta = paraBarra(path.relative(cwd, memoriaDir)) || PASTA;
  const estados = lerEstados(memoriaDir).filter(estado => citaEstado(entrada.prompt, estado) && marcarInjetado(entrada.session_id, estado.versao)).map(estado => blocoDoEstado(estado, pasta, entrada.prompt));
  const frentes = frentesCitadas(entrada.prompt, sincronizarHandoff(memoriaDir).frentes).slice(0, 1).filter(frente => marcarInjetado(entrada.session_id, frente.versao)).map(frente => blocoDaFrente(frente, pasta));
  if (!achadas.length) return responder([...frentes, ...estados]);
  registrarInjecao(memoriaDir, achadas.map(item => item.id));
  const linhas = achadas.map(item => `- ${pasta}/${limpar(item.caminho)}${item.geral ? ` (seção "${limpar(item.secao)}")` : ""}${item.superseded_by ? ` (substituída por ${limpar(item.superseded_by)})` : ""} - ${limpar(item.description).replace(/\s+/g, " ").slice(0, 256)}`);
  return responder([...frentes, ...estados, `Registros da memória ligados a este pedido (leia o que for relevante antes de agir):\n${cercar(linhas)}`]);
}

export function postToolUse(entrada) {
  const arquivo = entrada.tool_input?.file_path ?? entrada.tool_response?.filePath;
  if (!arquivo) return null;
  const absoluto = path.resolve(entrada.cwd ?? process.cwd(), arquivo);
  const memoriaDir = acharMemoriaConfiavel(path.dirname(absoluto));
  if (!memoriaDir) return null;
  const relativo = path.relative(normalizarCaminho(memoriaDir), normalizarCaminho(absoluto));
  if (relativo.startsWith("..") || path.isAbsolute(relativo)) return null;
  if (relativo.split(path.sep)[0] === PASTA_ESTADO) {
    const injetado = relativo.split(path.sep).length === 2 && absoluto.endsWith(".md") && path.basename(absoluto) !== "README.md" && fs.existsSync(absoluto);
    if (!injetado) return null;
    const tamanho = fs.readFileSync(absoluto, "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim().length;
    return tamanho > LIMITE_ESTADO ? contexto("PostToolUse", `memory-saver: o estado ${paraBarra(relativo)} tem ${tamanho} caracteres e só ${LIMITE_ESTADO} entram na sessão (teto de 10 mil do hook do Claude Code, junto com o resumo); enxugue as linhas até caber.`) : null;
  }
  if (ehHandoff(paraBarra(relativo))) {
    const avisoHandoff = avisoDaEscrita(memoriaDir, paraBarra(relativo), conversaAtual());
    return avisoHandoff ? contexto("PostToolUse", `memory-saver: ${avisoHandoff}.`) : null;
  }
  if (!PASTAS.includes(relativo.split(path.sep)[0]) || !absoluto.endsWith(".md")) return null;
  const { entradas } = atualizarIndice(memoriaDir);
  if (graphifyLigado(memoriaDir)) refazerMapaEmSegundoPlano(memoriaDir);
  if (!fs.existsSync(absoluto)) return null;
  const nome = paraBarra(path.relative(path.dirname(memoriaDir), absoluto));
  const avisos = [];
  const invalida = entradas.find(item => item.caminho === paraBarra(relativo) && item.erros.length);
  if (invalida) avisos.push(`frontmatter inválido em ${nome}: ${invalida.erros.join("; ")}`);
  const achados = detectarSensivel(fs.readFileSync(absoluto, "utf8"));
  if (achados.length) avisos.push(`possível dado sensível em ${nome}: ${achados.map(achado => `${achado.tipo} (linha ${achado.linha})`).join(", ")}. A memória não guarda dado sensível: remova ou troque por um marcador como <TOKEN> e registre só onde o dado fica`);
  return avisos.length ? contexto("PostToolUse", `memory-saver: ${avisos.join(". ")}.`) : null;
}

const TRATADORES = { SessionStart: sessionStart, UserPromptSubmit: userPromptSubmit, PostToolUse: postToolUse };
const AVISO_QUEBRADO = "memory-saver: não consegui ler a memória deste workspace; rode: node memory.js status";

export function rodarHook(evento) {
  let saida = {};
  try {
    const tratador = TRATADORES[evento];
    if (tratador) {
      const texto = fs.readFileSync(0, "utf8");
      let payload = {};
      try { payload = texto.trim() ? JSON.parse(texto) : {}; } catch { payload = null; }
      if (payload) {
        try { saida = tratador(payload) ?? {}; } catch { saida = evento === "SessionStart" ? { systemMessage: AVISO_QUEBRADO } : {}; }
      }
    }
  } catch {
    saida = {};
  }
  process.stdout.write(JSON.stringify(saida));
}
