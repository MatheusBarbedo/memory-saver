import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectarSensivel, redigir } from "../src/sensivel.js";

const vetores = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "vetores-sensiveis.json"), "utf8"));
const CPF_E_CNPJ = [
  ["CPF 529.982.247-25", "CPF"],
  ["cnpj 11.222.333/0001-81", "CNPJ"],
];

test("credenciais falsas são achadas, com e sem caractere invisível no meio", () => {
  for (const credencial of vetores.credenciais) {
    assert.ok(detectarSensivel(`usei ${credencial} ontem`).length > 0, credencial);
    for (const invisivel of vetores.invisiveis) {
      const meio = Math.floor(credencial.length / 2);
      const camuflada = credencial.slice(0, meio) + invisivel + credencial.slice(meio);
      assert.ok(detectarSensivel(camuflada).length > 0, `${credencial} com ${JSON.stringify(invisivel)}`);
    }
  }
});

test("atribuições, URL com senha, CPF e CNPJ válidos são achados", () => {
  for (const texto of vetores.atribuicoes) assert.ok(detectarSensivel(texto).length > 0, texto);
  for (const [texto, tipo] of CPF_E_CNPJ) assert.ok(detectarSensivel(texto).some(achado => achado.tipo === tipo), texto);
});

test("chave privada é achada em todas as formas, com e sem END", () => {
  for (const bloco of vetores.blocos_de_chave_privada) assert.ok(detectarSensivel(bloco).some(achado => achado.tipo === "chave privada"), bloco);
});

test("falsos positivos do vetor não disparam", () => {
  for (const texto of vetores.falsos_positivos) assert.deepEqual(detectarSensivel(texto), [], texto);
});

// Montados aqui para nenhum arquivo do repositório ter um texto com cara de chave de verdade.
const falso = tamanho => Array.from({ length: tamanho }, (_, i) => "aB3dE6gH9jK2mN5pQ8rS1tU4vW7xY0z"[(i * 7 + 3) % 31]).join("");
const ESCAPADA = String.fromCharCode(92, 34);
const COM_PREFIXO = { npm: ["npm_", 36], PyPI: ["pypi-AgE", 60], "GitLab deploy": ["gldt-", 20], "GitLab runner": ["glrt-", 20], "Hugging Face": ["hf_", 34], Bedrock: ["bedrock-api-key-", 80], "Gemini nova": ["AQ.Ab", 40], "Google acesso": ["ya29.", 60], "Google renovação": ["1//", 40] };
const POR_NOME = {
  "AWS secreta": valor => `{"SecretAccessKey": "${valor}"}`,
  "AWS sessão": valor => `"SessionToken": "${valor}"`,
  "Azure Service Bus": valor => `SharedAccessKeyName=Raiz;SharedAccessKey=${valor}`,
  "Azure Storage": valor => `AccountName=x;AccountKey=${valor};EndpointSuffix=y`,
  "renovação em camelCase": valor => `refreshToken: "${valor}"`,
  "seta do Ruby e do PHP": valor => `"password" => "${valor}"`,
  "JSON dentro de JSON": valor => `{${ESCAPADA}password${ESCAPADA}:${ESCAPADA}${valor}${ESCAPADA}}`,
  "Rails e Phoenix": valor => `secret_key_base: ${valor}`,
  "ambiente do Rails": valor => `SECRET_KEY_BASE=${valor}`,
  "senha da chave": valor => `GPG_PASSPHRASE=${valor}`,
  "autorização básica": valor => `Authorization: Basic ${valor}`,
  "JSON em base64 sem ponto": valor => `eyJ${valor}${valor}`,
};

test("chaves de serviço com prefixo próprio são chave de API, que a trava do commit recusa", () => {
  for (const [nome, [prefixo, tamanho]] of Object.entries(COM_PREFIXO)) {
    const chave = `${prefixo}${falso(tamanho)}`;
    assert.deepEqual(detectarSensivel(`usei ${chave} ontem`).map(achado => achado.tipo), ["chave de API"], nome);
    assert.equal(redigir(`usei ${chave} ontem`), "usei [REDACTED:chave de API] ontem", nome);
  }
});

test("segredo dito pelo nome do campo sai inteiro, em JSON, YAML, seta, ambiente e com espaço entre aspas", () => {
  for (const [nome, montar] of Object.entries(POR_NOME)) {
    const valor = falso(43);
    assert.ok(detectarSensivel(montar(valor)).length > 0, nome);
    assert.equal(redigir(montar(valor)).includes(valor.slice(-12)), false, nome);
  }
  assert.equal(redigir(`DB_PASSWORD='abre te sesamo 9'`), "DB_PASSWORD=[REDACTED:token]");
  assert.equal(redigir(`password: "abre te sesamo 9"`), "password: [REDACTED:token]");
});

test("segredo dentro de outro sai como um só, sem sobrar pedaço do de fora", () => {
  for (const texto of ['API_KEY="abre9te sesamo dourado"', 'CLIENT_SECRET="abre9te sesamo dourado"', 'DB_PASSWORD="abre te senha=xyz987 dourado"']) {
    const saida = redigir(`antes ${texto} depois`);
    assert.doesNotMatch(saida, /abre|sesamo|xyz987|dourado/, texto);
    assert.match(saida, /^antes [A-Z_]+=\[REDACTED:token\] depois$/, texto);
  }
});

test("texto comprido e repetitivo não trava o verificador", () => {
  for (const pedaco of ["a.", "access_", "A_", "senha: ", "<", 'KEY="', "secret", "eyJa", "eyJa-", "eyJabcdefgh/", "senha: \"a "]) {
    const texto = `${pedaco.repeat(Math.ceil(60000 / pedaco.length))}.`;
    const inicio = performance.now();
    redigir(texto);
    assert.ok(performance.now() - inicio < 500, pedaco);
  }
});

test("nome de segredo, marcador e prosa sobre chave não disparam", () => {
  for (const texto of ["existingSecret: banco-de-producao", "secret:\n  secretName: certificado-tls", "SharedAccessKeyName=RootManageSharedAccessKey", "PartitionKey=usuarios", "Access-Control-Allow-Credentials: true", "npm_config_registry aponta para o espelho", "a ação pypi-publish-release roda no fim", "o jogo bodo-glimt-2026-final-resumo-completo", "clientSecret: ${CLIENT_SECRET}", 'API_TOKEN="<seu-token>"', "o accessToken expira em 1 hora", "max_output_tokens = 16000", "privateKey: docs/chaves-2026.md", "refreshToken => src/auth2/refresh.ts", "sessionKey: sessao-2026-12-25", 'senha: "guardada no cofre do dono"']) assert.deepEqual(detectarSensivel(texto), [], texto);
});

test("redigir troca o segredo por marcador e preserva o resto", () => {
  const saida = redigir("antes sk-leak-0123456789abcdef0123 depois\n-----BEGIN PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\nfim");
  assert.match(saida, /antes \[REDACTED:chave de API\] depois/);
  assert.doesNotMatch(saida, /sk-leak|b3BlbnNz/);
  assert.match(saida, /fim$/);
});

test("canário: segredo plantado nunca aparece no que o memory-saver grava ou injeta", () => {
  const canario = "sk-canary-LEAK_ME_0123456789abcdef";
  assert.equal(redigir(`registro com ${canario}`).includes(canario), false);
  assert.ok(detectarSensivel(canario).length > 0);
});
