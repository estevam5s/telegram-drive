// Servidor novo, catálogo perdido: traz o catálogo da mensagem fixada no canal.
// Uso: CIFRA=... TOKEN=... CANAL=-100... node servidor/recuperar.js destino/bau.db
import { existsSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decifrarTudo } from "./cifra.js";
const BASE = process.env.TG_API || "https://api.telegram.org", { TOKEN, CANAL } = process.env, destino = process.argv[2];
if (!TOKEN || !CANAL || !destino) { console.error("Uso: CIFRA=... TOKEN=... CANAL=... node servidor/recuperar.js destino/bau.db"); process.exit(1); }
if (existsSync(destino)) { console.error("O destino já existe. Não vou escrever por cima."); process.exit(1); }
const api = async (m, c) => { const j = await (await fetch(`${BASE}/bot${TOKEN}/${m}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(c) })).json(); if (!j.ok) throw new Error(j.description); return j.result; };
const baixar = async (id) => Buffer.from(await (await fetch(`${BASE}/file/bot${TOKEN}/${(await api("getFile", { file_id: id })).file_path}`)).arrayBuffer());
const fixada = (await api("getChat", { chat_id: CANAL })).pinned_message?.document; if (!fixada) throw new Error("Não achei a mensagem fixada com o índice.");
const id = /^indice-(.+)\.bau$/.exec(fixada.file_name)[1], indice = JSON.parse(decifrarTudo(`${id}.indice`, await baixar(fixada.file_id))), partes = [];
for (const [i, p] of indice.partes.entries()) partes.push(decifrarTudo(`${id}.${i}`, await baixar(p)));
writeFileSync(destino, gunzipSync(Buffer.concat(partes))); console.log("Catálogo de", new Date(indice.quando).toISOString(), "gravado em", destino);
