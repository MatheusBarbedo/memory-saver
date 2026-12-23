import fs from "node:fs";

const ASSUNTOS = [
  ["publicar", "publicacao", "subir", "ar", "lancar", "deploy"],
  ["vetorial", "semantica", "embeddings", "significado"],
  ["imagem", "arte", "desenho", "sprite"],
  ["dormir", "desligar", "madrugada"],
  ["idioma", "portugues", "ingles", "lingua"],
  ["imposto", "fiscal", "nota"],
];

if (process.env.VETORIZADOR_FALSO_QUEBRADO) process.exit(3);
if (process.env.VETORIZADOR_FALSO_REGISTRO) fs.appendFileSync(process.env.VETORIZADOR_FALSO_REGISTRO, "chamado\n");
const textos = JSON.parse(fs.readFileSync(0, "utf8"));
const vetores = textos.map(texto => {
  const palavras = texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/);
  const bruto = [...ASSUNTOS.map(grupo => palavras.filter(palavra => grupo.includes(palavra)).length), 0.2];
  const norma = Math.hypot(...bruto);
  return Buffer.from(Float32Array.from(bruto, valor => valor / norma).buffer).toString("base64");
});
process.stdout.write(JSON.stringify(vetores));
