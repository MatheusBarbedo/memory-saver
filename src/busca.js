import { termos } from "./casamento.js";
import { expirada } from "./memoria.js";
import { chaveDoTexto, textoCurto, tituloDe, trechosDe } from "./textos.js";

const PESO_DO_CAMPO = { titulo: 3, descricao: 2, corpo: 1 };
const SATURACAO = 1.2;
const TAMANHO = 0.6;
export const PESOS = { palavra: 0.34, conversa: 0.44, curto: 0.48, trecho: 0.48, regra: 1.11, mesmo: 0.44, outro: -1.24 };
export const PESOS_SEM_VETOR = { palavra: 0.72, conversa: 0.53, curto: 0, trecho: 0, regra: 1.11, mesmo: 0.45, outro: -1.25 };
const REGRAS = new Set(["feedback", "decision", "user"]);
const NEUTROS = new Set(["ferramentas"]);
const FRACAO_DO_PRINCIPAL = 0.5;

export const vigente = (entrada, dataHoje) => entrada.erros.length === 0 && !entrada.superseded_by && !expirada(entrada, dataHoje);
export const ehRegra = entrada => REGRAS.has(entrada.tipo);

function indiceDePalavras(entradas) {
  const campos = entradas.map(entrada => ({
    titulo: termos(`${tituloDe(entrada)} ${entrada.contexto ?? ""}`),
    descricao: termos(entrada.description),
    corpo: termos(entrada.corpo),
  }));
  const nomes = Object.keys(PESO_DO_CAMPO);
  const media = Object.fromEntries(nomes.map(nome => [nome, campos.reduce((soma, campo) => soma + campo[nome].length, 0) / Math.max(1, campos.length) || 1]));
  const contagens = campos.map(campo => {
    const mapa = new Map();
    for (const nome of nomes) {
      const norma = 1 - TAMANHO + TAMANHO * (campo[nome].length / media[nome]);
      for (const termo of campo[nome]) mapa.set(termo, (mapa.get(termo) ?? 0) + PESO_DO_CAMPO[nome] / norma);
    }
    return mapa;
  });
  const presenca = new Map();
  for (const mapa of contagens) for (const termo of mapa.keys()) presenca.set(termo, (presenca.get(termo) ?? 0) + 1);
  const raridade = termo => Math.log(1 + (contagens.length - presenca.get(termo) + 0.5) / (presenca.get(termo) + 0.5));
  return consulta => {
    const procurados = [...new Set(termos(consulta))].filter(termo => presenca.has(termo));
    return contagens.map(mapa => Math.sqrt(procurados.reduce((soma, termo) => {
      const vezes = mapa.get(termo);
      return vezes ? soma + raridade(termo) * (vezes * (SATURACAO + 1)) / (vezes + SATURACAO) : soma;
    }, 0)));
  };
}

export const cosseno = (a, b) => {
  let soma = 0;
  for (let i = 0; i < a.length; i++) soma += a[i] * b[i];
  return soma;
};

function padronizar(valores) {
  const presentes = valores.filter(Number.isFinite);
  const media = presentes.reduce((a, b) => a + b, 0) / Math.max(1, presentes.length);
  const desvio = Math.sqrt(presentes.reduce((a, b) => a + (b - media) ** 2, 0) / Math.max(1, presentes.length)) || 1;
  return valores.map(valor => Number.isFinite(valor) ? (valor - media) / desvio : 0);
}

export function buscar({ fala, conversa = "", entradas, projetos = null, vetor = null, vetores = null, dataHoje }) {
  const candidatas = entradas.filter(entrada => vigente(entrada, dataHoje));
  if (!candidatas.length) return [];
  const comVetor = Boolean(vetor && vetores?.tamanho);
  const pesos = comVetor ? PESOS : PESOS_SEM_VETOR;
  const indice = indiceDePalavras(candidatas);
  const proximidade = texto => { const achado = vetores.pegar(chaveDoTexto(texto)); return achado ? cosseno(vetor, achado) : NaN; };
  const melhorTrecho = entrada => {
    let melhor = { nota: NaN, trecho: null };
    for (const trecho of trechosDe(entrada)) {
      const nota = proximidade(trecho);
      if (Number.isFinite(nota) && !(melhor.nota >= nota)) melhor = { nota, trecho };
    }
    return melhor;
  };
  const melhores = candidatas.map(entrada => comVetor ? melhorTrecho(entrada) : { nota: NaN, trecho: null });
  const colunas = {
    palavra: padronizar(indice(fala)),
    conversa: padronizar(conversa ? indice(conversa) : candidatas.map(() => 0)),
    curto: comVetor ? padronizar(candidatas.map(entrada => proximidade(textoCurto(entrada)))) : candidatas.map(() => 0),
    trecho: comVetor ? padronizar(melhores.map(melhor => melhor.nota)) : candidatas.map(() => 0),
  };
  const doProjeto = entrada => {
    if (!entrada.contexto || NEUTROS.has(entrada.contexto) || !projetos?.maior) return 0;
    const vezes = projetos.contas.get(entrada.contexto) ?? 0;
    return vezes === 0 ? pesos.outro : vezes >= projetos.maior * FRACAO_DO_PRINCIPAL ? pesos.mesmo : 0;
  };
  return candidatas.map((entrada, i) => ({
    entrada,
    trecho: melhores[i].trecho,
    nota: ["palavra", "conversa", "curto", "trecho"].reduce((soma, coluna) => soma + pesos[coluna] * colunas[coluna][i], 0) + (ehRegra(entrada) ? pesos.regra : 0) + doProjeto(entrada),
  })).sort((a, b) => b.nota - a.nota || a.entrada.id.localeCompare(b.entrada.id));
}
