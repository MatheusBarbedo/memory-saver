import fs from "node:fs";
import path from "node:path";
import { hoje, lerTexto, normalizarCaminho, registrarEntrega, registrarInjecao } from "./estado.js";
import { acharMemoriaConfiavel, contextoAberto, lerEntradas, PASTA, PASTAS } from "./memoria.js";
import { atualizarIndice, NOME_INDICE, tituloNoIndice } from "./indice.js";
import { casar, termos } from "./casamento.js";
import { blocoDasRegrasGerais, blocoDasRegrasDoProjeto, cercar, limpar, montarResumo, orcamentoDoResumo } from "./resumo.js";
import { detectarSensivel } from "./sensivel.js";
import { graphifyLigado, refazerMapaEmSegundoPlano } from "./mapa.js";
import { avisoDaEscrita, blocoDaFrente, contextoDoHandoff, ehHandoff, frentesCitadas, sincronizarHandoff } from "./handoff.js";
import { avisoDeContexto } from "./contexto.js";
import { blocoDoEstado, citaEstado, cortarPorLinha, esquecerSessao, jaInjetado, LIMITE_ESTADO, lerEstados, marcarInjetado, PASTA_ESTADO, TETO_HOOK } from "./estados.js";
import { lerPedido } from "./fala.js";
import { lerConversa, projetosCitados } from "./conversa.js";
import { buscar, vigente } from "./busca.js";
import { blocoDaBusca, escolher } from "./entrega.js";
import { indexarEmSegundoPlano, lerVetores, parecidosCom, semVetor, significadoLigado, vetorDaFala } from "./significado.js";
import { chaveDoTexto, textoCurto } from "./textos.js";

const MENOR_ESTADO = 2500;
const MOLDURA_DO_ESTADO = 900;
const MENOR_FALA = 12;
const VEZES_DA_PASTA = 6;
const MAXIMO_DE_PARECIDOS = 2;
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
  const gerais = blocoDasRegrasGerais(entradas, { pasta, dataHoje: hoje() });
  const espaco = TETO_HOOK - [gerais, handoff].filter(Boolean).join("\n\n").length - MOLDURA_DO_ESTADO;
  const estados = lerEstados(memoriaDir).filter(estado => estado.contexto === aberto && marcarInjetado(entrada.session_id, estado.versao)).map(estado => blocoDoEstado(estado, pasta, "", Math.max(MENOR_ESTADO, Math.min(LIMITE_ESTADO, espaco))));
  const blocosExtras = [gerais, handoff, ...estados].filter(Boolean);
  const sobra = TETO_HOOK - blocosExtras.join("\n\n").length - 2;
  const resumo = sobra > 0 ? montarResumo(entradas, { pasta, contexto: aberto, dataHoje: hoje(), orcamento: Math.min(orcamentoDoResumo(), sobra), semGerais: Boolean(gerais) }) : "";
  if (significadoLigado() && semVetor(entradas, lerVetores(memoriaDir)).length) indexarEmSegundoPlano(memoriaDir);
  return contexto("SessionStart", cortarPorLinha([resumo, ...blocosExtras].filter(Boolean).join("\n\n"), TETO_HOOK, "contexto cortado no teto do hook"));
}

function lerProjetos({ entradas, estados, pedido, conversa, aberto }) {
  const contextos = [...new Set([...entradas.map(entrada => entrada.contexto), ...estados.map(estado => estado.contexto)].filter(Boolean))];
  const pistas = [conversa.tudo, pedido.fala, process.env.CONVERSA_TITULO, ...Array(VEZES_DA_PASTA).fill([aberto, process.env.CONVERSA_PASTA].filter(Boolean).join(" "))];
  return projetosCitados(pistas.filter(Boolean).join("\n"), contextos, Object.fromEntries(estados.map(estado => [estado.contexto, estado.termos])));
}

function porSignificado({ entrada, memoriaDir, entradas, pedido, conversa, projetos, pasta }) {
  const inicio = Date.now();
  const vetores = lerVetores(memoriaDir);
  if (semVetor(entradas, vetores).length) indexarEmSegundoPlano(memoriaDir);
  const vetor = vetores.tamanho ? vetorDaFala(pedido.fala) : null;
  const ordenadas = buscar({ fala: pedido.fala, conversa: [process.env.CONVERSA_TITULO, conversa.recente || pedido.antes].filter(Boolean).join("\n"), entradas, projetos, vetor, vetores, dataHoje: hoje() });
  const chave = item => chaveDoTexto(`${item.id}\n${item.description}\n${item.corpo}`).slice(0, 10);
  const escolhidas = escolher(ordenadas, item => jaInjetado(entrada.session_id, `t:${chave(item)}`) ? "texto" : jaInjetado(entrada.session_id, `p:${chave(item)}`) ? "ponteiro" : null);
  const novas = [...escolhidas.comTexto, ...escolhidas.ponteiros];
  if (novas.length) marcarInjetado(entrada.session_id, ...escolhidas.comTexto.map(item => `t:${chave(item.entrada)}`), ...escolhidas.ponteiros.map(item => `p:${chave(item.entrada)}`));
  if (novas.length) registrarInjecao(memoriaDir, novas.map(item => item.entrada.id));
  registrarEntrega({ sessao: entrada.session_id ?? null, fala: pedido.fala.slice(0, 160), projeto: projetos.principal, vetor: Boolean(vetor), ms: Date.now() - inicio, texto: escolhidas.comTexto.map(item => [item.entrada.id, Number(item.nota.toFixed(2))]), ponteiro: escolhidas.ponteiros.map(item => [item.entrada.id, Number(item.nota.toFixed(2))]) });
  return blocoDaBusca(escolhidas, pasta);
}

function porPalavra({ memoriaDir, entradas, pedido, cwd, pasta }) {
  const achadas = casar(pedido.fala, entradas, { contexto: contextoAberto(cwd), dataHoje: hoje() });
  if (!achadas.length) return "";
  registrarInjecao(memoriaDir, achadas.map(item => item.id));
  const linhas = achadas.map(item => `- ${pasta}/${limpar(item.caminho)}${item.geral ? ` (seção "${limpar(item.secao)}")` : ""}${item.superseded_by ? ` (substituída por ${limpar(item.superseded_by)})` : ""} - ${limpar(item.description).replace(/\s+/g, " ").slice(0, 256)}`);
  return `Registros da memória ligados a este pedido (leia o que for relevante antes de agir):\n${cercar(linhas)}`;
}

export function userPromptSubmit(entrada) {
  if (!entrada.prompt) return null;
  const cwd = entrada.cwd ?? process.cwd();
  const memoriaDir = acharMemoriaConfiavel(cwd);
  if (!memoriaDir) return null;
  const aviso = avisoDeContexto(entrada);
  const pedido = lerPedido(entrada.prompt);
  const pasta = paraBarra(path.relative(cwd, memoriaDir)) || PASTA;
  const livre = TETO_HOOK - (aviso ? aviso.length + 2 : 0);
  const blocos = [];
  const sobra = () => livre - blocos.join("\n\n").length - 2;
  const responder = () => {
    if (!aviso && !blocos.length) return null;
    return contexto("UserPromptSubmit", [aviso, blocos.length ? cortarPorLinha(blocos.join("\n\n"), livre, "contexto cortado no teto do hook") : ""].filter(Boolean).join("\n\n"));
  };
  if (!pedido.fala) return responder();

  const { frentes } = sincronizarHandoff(memoriaDir);
  const [frente] = frentesCitadas(pedido.origem === "dono" ? pedido.fala : pedido.texto, frentes);
  if (frente && marcarInjetado(entrada.session_id, frente.versao)) blocos.push(blocoDaFrente(frente, pasta));
  if (pedido.origem === "sistema") return responder();

  const entradas = lerEntradas(memoriaDir);
  const estados = lerEstados(memoriaDir);
  const ligado = significadoLigado();
  const conversa = ligado ? lerConversa(entrada.transcript_path, pedido.fala) : { recente: "", tudo: "" };
  const projetos = lerProjetos({ entradas, estados, pedido, conversa, aberto: contextoAberto(cwd) });
  const achados = !ligado ? porPalavra({ memoriaDir, entradas, pedido, cwd, pasta })
    : pedido.fala.length < MENOR_FALA || !termos(pedido.fala).length ? "" : porSignificado({ entrada, memoriaDir, entradas, pedido, conversa, projetos, pasta });

  for (const estado of estados.filter(item => citaEstado(pedido.fala, item) || (ligado && item.contexto === projetos.principal))) {
    const reservado = achados ? achados.length + 2 : 0;
    const espaco = sobra() - reservado;
    if (espaco < MENOR_ESTADO + MOLDURA_DO_ESTADO || !marcarInjetado(entrada.session_id, estado.versao)) continue;
    blocos.push(blocoDoEstado(estado, pasta, pedido.fala, Math.min(LIMITE_ESTADO, espaco - MOLDURA_DO_ESTADO)));
  }
  const regras = ligado && projetos.principal ? blocoDasRegrasDoProjeto(entradas, { pasta, contexto: projetos.principal, dataHoje: hoje() }) : null;
  if (regras && regras.texto.length + 2 <= sobra() - (achados ? achados.length + 2 : 0) && marcarInjetado(entrada.session_id, regras.versao)) blocos.push(regras.texto);
  if (achados) blocos.push(achados);
  return responder();
}

function avisoDeParecido(memoriaDir, entradas, gravadas, { indiceDeAntes, criou }) {
  const nasceu = item => (criou && !item.geral) || (indiceDeAntes !== null && !indiceDeAntes.includes(tituloNoIndice(item)));
  const nova = significadoLigado() ? gravadas.find(item => !item.erros.length && nasceu(item)) : null;
  if (!nova) return null;
  const parecidos = parecidosCom(nova, entradas.filter(item => vigente(item, hoje())), lerVetores(memoriaDir), vetorDaFala(textoCurto(nova))).slice(0, MAXIMO_DE_PARECIDOS);
  if (!parecidos.length) return null;
  return `registro novo muito parecido com ${parecidos.map(({ outra }) => limpar(outra.id)).join(" e ")}: leia antes de seguir. Se for o mesmo assunto, junte num só; se o antigo perdeu a vez, marque nele quem o substitui (superseded_by, ou "Substituída por:" na seção geral); se são coisas diferentes, siga`;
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
  const indiceDeAntes = lerTexto(path.join(memoriaDir, NOME_INDICE));
  const { entradas } = atualizarIndice(memoriaDir);
  if (graphifyLigado(memoriaDir)) refazerMapaEmSegundoPlano(memoriaDir);
  indexarEmSegundoPlano(memoriaDir);
  if (!fs.existsSync(absoluto)) return null;
  const nome = paraBarra(path.relative(path.dirname(memoriaDir), absoluto));
  const avisos = [];
  const gravadas = entradas.filter(item => normalizarCaminho(path.join(memoriaDir, item.caminho)) === normalizarCaminho(absoluto));
  const invalida = gravadas.find(item => item.erros.length);
  if (invalida) avisos.push(`${invalida.geral ? "seção inválida" : "frontmatter inválido"} em ${nome}: ${invalida.erros.join("; ")}`);
  const achados = detectarSensivel(fs.readFileSync(absoluto, "utf8"));
  if (achados.length) avisos.push(`possível dado sensível em ${nome}: ${achados.map(achado => `${achado.tipo} (linha ${achado.linha})`).join(", ")}. A memória não guarda dado sensível: remova ou troque por um marcador como <TOKEN> e registre só onde o dado fica`);
  const parecido = avisoDeParecido(memoriaDir, entradas, gravadas, { indiceDeAntes, criou: entrada.tool_response?.type === "create" });
  if (parecido) avisos.push(parecido);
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
