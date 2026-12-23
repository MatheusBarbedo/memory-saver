const MENSAGEM = /<mensagem\b([^>]*)>\r?\n?([\s\S]*?)\r?\n?<\/mensagem>/g;
const DIVISA_DO_CODEX = "--- mensagens novas ---";
const DO_SISTEMA = /<aviso-da-conversa>|\[Nota da Conversa\]|<task-notification>|\[SYSTEM NOTIFICATION|<local-command|<bash-(?:input|stdout|stderr)>/;
const TRABALHO = /\bem segundo plano w\d+ «([^»\n]+)»/;
const PEDIDO_DO_TRABALHO = /(?:^|\n)Pedido:\n([\s\S]*?)(?=\n\nRelatório de |\n<\/aviso-da-conversa>|$)/;
const CONSULTA = /(?:^|\n)(?:Pergunta|Pedido) do (?:Claude|Codex):\n([\s\S]*?)(?:\n\nÚltimas mensagens da conversa principal[^\n]*\n([\s\S]*))?$/;
const CABECA_DA_CONSULTA = /^\s*O (?:Claude|Codex) te (?:fez uma pergunta|passou um pedido) numa (?:consulta|conversa)/;
const LIMITE_FALA = 1500;

const semAnexos = texto => texto.split(/\r?\n/).filter(linha => !/^\s*\[anexo: .*\]\s*$/.test(linha)).join("\n").trim();
const semMarcas = texto => texto.replace(/<\/?(?:command-(?:message|name|args)|skill-format|user-prompt-submit-hook)>/g, " ").trim();
const cortar = texto => texto.length > LIMITE_FALA ? texto.slice(-LIMITE_FALA) : texto;

export function lerPedido(prompt) {
  const bruto = String(prompt ?? "");
  const divisa = bruto.indexOf(DIVISA_DO_CODEX);
  const texto = divisa >= 0 ? bruto.slice(divisa + DIVISA_DO_CODEX.length) : bruto;
  const [, consulta, conversaPrincipal = ""] = CABECA_DA_CONSULTA.test(texto) ? texto.match(CONSULTA) ?? [] : [];
  if (consulta?.trim()) return { origem: "agente", fala: cortar(consulta.trim()), antes: conversaPrincipal.replace(/<\/?mensagem\b[^>]*>/g, "").trim().slice(-1200), texto };
  const mensagens = [...texto.matchAll(MENSAGEM)].map(([, atributos, corpo]) => ({ dono: /\bautor="dono"/.test(atributos), corpo: semAnexos(corpo) })).filter(item => item.corpo);
  const titulo = texto.match(TRABALHO)?.[1] ?? "";
  const pedido = texto.match(PEDIDO_DO_TRABALHO)?.[1]?.trim() ?? "";
  if (mensagens.length) {
    const ultimaDeOutro = mensagens.findLastIndex(item => !item.dono);
    const novas = mensagens.slice(ultimaDeOutro + 1);
    const escolhidas = novas.length ? novas : [mensagens.findLast(item => item.dono) ?? mensagens.at(-1)];
    const antes = mensagens.filter(item => !escolhidas.includes(item)).map(item => item.corpo).join("\n");
    return { origem: escolhidas[0].dono ? "dono" : "agente", fala: cortar([titulo, ...escolhidas.map(item => item.corpo)].filter(Boolean).join("\n")), antes: antes.slice(-1200), texto };
  }
  if (titulo && pedido) return { origem: "agente", fala: cortar(`${titulo}\n${pedido}`), antes: "", texto };
  if (DO_SISTEMA.test(texto)) return { origem: "sistema", fala: titulo, antes: "", texto };
  return { origem: "dono", fala: cortar(semMarcas(texto)), antes: "", texto };
}
