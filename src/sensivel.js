const somenteDigitos = texto => texto.replace(/\D/g, "");

function cpfValido(texto) {
  const d = somenteDigitos(texto);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const digito = tamanho => {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(d[i]) * (tamanho + 1 - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}

function cnpjValido(texto) {
  const d = somenteDigitos(texto);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const digito = tamanho => {
    const pesos = tamanho === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((total, peso, i) => total + Number(d[i]) * peso, 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(12) === Number(d[12]) && digito(13) === Number(d[13]);
}

const INVISIVEIS = /[\u00ad\u034f\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u3164\ufe00-\ufe0f\ufeff\uffa0]|[\u{e0000}-\u{e007f}\u{e0100}-\u{e01ef}]/gu;
export const semInvisiveis = texto => String(texto).replace(INVISIVEIS, "");

const ehMarcador = valor => /^["']?(<[^>]*>|\$\{?[\w.]+\}?|\*+|x+|\.\.\.|seu[_-]?\w*|sua[_-]?\w*|your[_-]?\w*|changeme|example|exemplo|placeholder)["']?$/i.test(valor);

const valorComPinta = valor => /[\d@!#$%^&*+\/=]/.test(valor) || valor.length >= 12;
const CAMINHO_OU_NOME = /\/.*\.[a-z0-9]{1,5}$|^(?:[a-z]+|\d+)(?:[-_./](?:[a-z]+|\d+))+$/i;
const valorGerado = valor => /\d/.test(valor) && /[A-Za-z]/.test(valor) && !CAMINHO_OU_NOME.test(valor);
const fraseComNumero = valor => /\s/.test(valor) && /\d/.test(valor);

const QUEBRA =String.raw`(?:\r?\n|\\n)`;
const CABECALHO_CHAVE_PRIVADA = String.raw`-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----`;
const CORPO_CHAVE = String.raw`(?:[ \t]*(?:[A-Za-z][A-Za-z-]*: [^\n\\]*)?${QUEBRA})*[ \t]*[A-Za-z0-9+/=]{16,}`;

const PREFIXOS_DE_CHAVE = [
  "github_pat_[A-Za-z0-9_]{20,}", "gh[pousr]_[A-Za-z0-9]{20,}", "sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}", "(?:sk|rk)_live_[A-Za-z0-9]{16,}",
  "(?:AKIA|ASIA)[0-9A-Z]{16}", "AIza[0-9A-Za-z_-]{30,}", String.raw`AQ\.Ab[A-Za-z0-9_-]{30,}`, String.raw`ya29\.[A-Za-z0-9_-]{30,}`, "1//[A-Za-z0-9_-]{30,}",
  "xox[abprs]-[A-Za-z0-9-]{10,}", "xapp-[A-Za-z0-9-]{10,}", "EAA[A-Za-z0-9]{20,}", "bedrock-api-key-[A-Za-z0-9+/]{32,}",
  String.raw`gl(?:pat|dt|rtr?|cbt|ptt|ft|agent|wt|oas|soat|ffct)-[A-Za-z0-9_-]{20,}(?:\.[A-Za-z0-9_-]+)*`, "npm_[A-Za-z0-9]{36,}", "pypi-AgE[A-Za-z0-9_-]{50,}", "hf_[A-Za-z0-9]{30,}",
];
const NOME_DE_SEGREDO = "(?:api[_-]?key|apikey|access[_-]?token|auth[_-]?token|token|secret|client[_-]?secret|password|passwd|senha|chave)";
const NOME_COMPOSTO = "[A-Za-z0-9]*(?:api|auth|access|secret|security|private|session|refresh|client|consumer|subscription|app|bearer|account)[_-]?(?:key|token|secret)";
const NOME_DE_AMBIENTE = "[A-Z][A-Z0-9_]*_(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PASS|PWD|CREDENTIALS?|PASSPHRASE|PEPPER|SALT)";
const ASPA = String.raw`(?:\\*["'])?`;
const RECEBE = String.raw`\b${ASPA}\s*(?:=>|[:=])\s*`;
const atribuicao = (nome, valor, opcoes = "gi") => new RegExp(String.raw`\b${nome}${RECEBE}${valor}`, opcoes);

const REGRAS = [
  { tipo: "chave privada", padrao: new RegExp(`${CABECALHO_CHAVE_PRIVADA}${QUEBRA}${CORPO_CHAVE}`, "g") },
  { tipo: "CPF", padrao: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{11}\b/g, valido: cpfValido },
  { tipo: "CNPJ", padrao: /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b|\b\d{14}\b/g, valido: cnpjValido },
  { tipo: "chave de API", padrao: new RegExp(String.raw`\b(?:${PREFIXOS_DE_CHAVE.join("|")})\b`, "g") },
  { tipo: "token", padrao: /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g },
  { tipo: "token", padrao: /(?<![A-Za-z0-9_+\/-])eyJ[A-Za-z0-9_+\/-]{60,}={0,2}(?![A-Za-z0-9_+\/.=-])/g },
  { tipo: "token", padrao: /\b\d{8,10}:[A-Za-z0-9_-]{35,}\b/g },
  { tipo: "token", padrao: /\bBearer\s+([A-Za-z0-9._~+\/-]{20,}=*)/g, grupo: 1 },
  { tipo: "token", padrao: atribuicao("Authorization", String.raw`${ASPA}Basic\s+([A-Za-z0-9+/]{8,}={0,2})`), grupo: 1 },
  { tipo: "token", padrao: atribuicao(NOME_DE_SEGREDO, String.raw`${ASPA}([A-Za-z0-9_\-./+=@!#$%^&*]{6,})`), grupo: 1, valido: valorComPinta },
  { tipo: "token", padrao: atribuicao("(?:password|passwd|senha|passphrase)", String.raw`("[^"\r\n]{6,}"|'[^'\r\n]{6,}')`), grupo: 1, valido: fraseComNumero },
  { tipo: "token", padrao: atribuicao(NOME_COMPOSTO, String.raw`${ASPA}([A-Za-z0-9_\-./+=@!#$%^&*~]{8,})`), grupo: 1, valido: valorGerado },
  { tipo: "token", padrao: atribuicao("secret_key_base", `${ASPA}([A-Za-z0-9_+/=-]{20,})`), grupo: 1 },
  { tipo: "token", padrao: atribuicao(NOME_DE_AMBIENTE, String.raw`("[^"\r\n]+"|'[^'\r\n]+'|\S+)`, "g"), grupo: 1 },
  { tipo: "senha em string de conexão", padrao: /\b(?:password|pwd|senha)\s*=\s*([^;'"\s]+)/gi, grupo: 1 },
  { tipo: "senha em URL", padrao: /\b[a-z][a-z0-9+.-]{0,30}:\/\/[^\s:\/@]+:([^\s@\/]+)@/gi, grupo: 1 },
];

function acharTrechos(textoLimpo) {
  const trechos = [];
  for (const regra of REGRAS) {
    for (const casamento of textoLimpo.matchAll(regra.padrao)) {
      const valor = regra.grupo ? casamento[regra.grupo] : casamento[0];
      if (!valor || ehMarcador(valor)) continue;
      if (regra.valido && !regra.valido(valor)) continue;
      const inicio = regra.grupo ? casamento.index + casamento[0].lastIndexOf(valor) : casamento.index;
      trechos.push({ tipo: regra.tipo, inicio, fim: inicio + valor.length });
    }
  }
  return trechos;
}

export function detectarSensivel(texto) {
  const limpo = semInvisiveis(texto);
  const vistos = new Set();
  return acharTrechos(limpo)
    .map(({ tipo, inicio }) => ({ tipo, linha: limpo.slice(0, inicio).split("\n").length }))
    .filter(achado => {
      const chave = `${achado.tipo}:${achado.linha}`;
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
}

function juntarSobrepostos(trechos) {
  const juntos = [];
  for (const trecho of trechos.toSorted((a, b) => a.inicio - b.inicio || b.fim - a.fim)) {
    const ultimo = juntos.at(-1);
    if (ultimo && trecho.inicio < ultimo.fim) ultimo.fim = Math.max(ultimo.fim, trecho.fim);
    else juntos.push({ ...trecho });
  }
  return juntos;
}

export function redigir(texto) {
  const limpo = semInvisiveis(texto);
  let saida = "";
  let ate = 0;
  for (const { tipo, inicio, fim } of juntarSobrepostos(acharTrechos(limpo))) {
    saida += `${limpo.slice(ate, inicio)}[REDACTED:${tipo}]`;
    ate = fim;
  }
  return saida + limpo.slice(ate);
}
