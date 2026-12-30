// Cópia do catálogo no próprio canal. Sem ela, perder o servidor seria perder os nomes e o endereço de tudo.
import { createReadStream, createWriteStream, readFileSync, rmSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { join } from "node:path";
import { TMP, agora, anotar, db, emitir, gravar, ler, novoId } from "./banco.js";
import { cifrar } from "./cifra.js";
import * as tg from "./telegram.js";
const PARTE = 18 * 1024 * 1024; let fazendo = null;
export const copiar = () => (fazendo ||= fazer().finally(() => (fazendo = null)));
async function fazer() {
  if (!tg.pronto()) return null; const t = join(TMP, `catalogo-${novoId(4)}`); db.prepare("vacuum into ?").run(t);
  let b; try { b = gzipSync(readFileSync(t), { level: 6 }); } finally { rmSync(t, { force: true }); }
  const id = novoId(12), n = Math.ceil(b.length / PARTE), partes = []; for (let i = 0; i < n; i++) partes.push(await tg.mandar(cifrar(`${id}.${i}`, b.subarray(i * PARTE, (i + 1) * PARTE)), `catalogo-${id}-${i + 1}de${n}.bau`));
  // a mensagem fixada diz, a quem tiver a chave, onde está cada parte do catálogo
  const indice = cifrar(`${id}.indice`, Buffer.from(JSON.stringify({ quando: agora(), partes: partes.map((p) => p.arquivo) }))), m = await tg.mandar(indice, `indice-${id}.bau`, "Índice do Baú. Não apague."); await tg.api("pinChatMessage", { chat_id: tg.canal().id, message_id: m.msg, disable_notification: true }).catch(() => {});
  const l = [{ id, quando: agora(), bytes: b.length, msgs: [...partes.map((p) => p.msg), m.msg] }, ...ler("copias", [])]; for (const velha of l.splice(7)) await tg.apagarMensagens(velha.msgs).catch(() => {});
  gravar("copias", l); anotar("Copiou o catálogo para o Telegram"); emitir("telegram"); return l[0];
}
export const ultimas = () => ler("copias", []).map(({ quando, bytes }) => ({ quando, bytes }));
export { createReadStream, createWriteStream, gunzipSync };
