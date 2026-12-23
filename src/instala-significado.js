import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { faltaParaOSignificado, MODELO, pastaDoModelo } from "./significado.js";

const RAIZ_FERRAMENTA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BINARIOS = path.join(RAIZ_FERRAMENTA, "node_modules", "onnxruntime-node", "bin");

const sha256 = arquivo => {
  const soma = crypto.createHash("sha256");
  const descritor = fs.openSync(arquivo, "r");
  try {
    const parte = Buffer.alloc(1 << 20);
    for (let lidos = fs.readSync(descritor, parte); lidos > 0; lidos = fs.readSync(descritor, parte)) soma.update(parte.subarray(0, lidos));
  } finally {
    fs.closeSync(descritor);
  }
  return soma.digest("hex");
};

function instalarPacotes() {
  const npm = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
  const [comando, argumentos] = fs.existsSync(npm) ? [process.execPath, [npm]] : ["npm", []];
  const resultado = spawnSync(comando, [...argumentos, "ci", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: RAIZ_FERRAMENTA, stdio: "inherit", windowsHide: true });
  if (resultado.status !== 0) throw new Error("o npm não instalou os pacotes da busca por significado");
}

function tirarOutrosSistemas() {
  if (!fs.existsSync(BINARIOS)) return;
  for (const versao of fs.readdirSync(BINARIOS)) {
    for (const sistema of fs.readdirSync(path.join(BINARIOS, versao))) {
      if (sistema !== process.platform) fs.rmSync(path.join(BINARIOS, versao, sistema), { recursive: true, force: true });
      else for (const arquitetura of fs.readdirSync(path.join(BINARIOS, versao, sistema))) if (arquitetura !== process.arch) fs.rmSync(path.join(BINARIOS, versao, sistema, arquitetura), { recursive: true, force: true });
    }
  }
}

async function baixar(nome, { caminho, hash }) {
  const destino = path.join(pastaDoModelo(), nome);
  if (fs.existsSync(destino) && sha256(destino) === hash) return false;
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const parcial = `${destino}.parcial`;
  const resposta = await fetch(`${MODELO.origem}/${caminho}`);
  if (!resposta.ok) throw new Error(`o download de ${nome} respondeu ${resposta.status}`);
  const saida = fs.openSync(parcial, "w");
  try { for await (const parte of resposta.body) fs.writeSync(saida, parte); } finally { fs.closeSync(saida); }
  if (sha256(parcial) !== hash) {
    fs.rmSync(parcial, { force: true });
    throw new Error(`${nome} veio diferente do esperado; nada foi instalado`);
  }
  fs.renameSync(parcial, destino);
  return true;
}

export async function instalarSignificado(avisar = () => {}) {
  if (faltaParaOSignificado().some(item => item.startsWith("pacote"))) {
    avisar("Instalando os pacotes (onnxruntime-node e tokenizers)...");
    instalarPacotes();
  }
  tirarOutrosSistemas();
  for (const [nome, arquivo] of Object.entries(MODELO.arquivos)) {
    avisar(`${nome}: ${await baixar(nome, arquivo) ? "baixado e conferido" : "já estava conferido"}`);
  }
}
