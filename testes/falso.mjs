// Telegram de mentira, com as mesmas regras que importam: 20 MB na descida, 50 MB na subida, 429 e queda de rede sob pedido.
import { createServer } from "node:http";
export function telegram() {
  const arquivos = new Map(), mensagens = new Map(), atualizacoes = []; let seq = 10, fixada = null; const e = { arquivos, mensagens, falhar: 0, limitar: 0, chamadas: {}, atualizacoes, token: "123456:" + "A".repeat(35), dono: [] };
  const nova = (m) => { m.message_id = ++seq; mensagens.set(seq, m); return m; };
  e.mandarAoBot = (m) => atualizacoes.push({ update_id: ++seq, message: { chat: { id: 7, type: "private" }, from: { id: 7, first_name: "Dono" }, date: Date.now() / 1000 | 0, message_id: ++seq, ...m } }); e.por = (buf) => { const id = "F" + ++seq; arquivos.set(id, buf); return id; };
  const s = createServer(async (q, r) => {
    const l = []; for await (const x of q) l.push(x); const b = Buffer.concat(l), f = /^\/file\/bot[^/]+\/(.+)$/.exec(q.url); if (f) { if (e.falhar > 0) { e.falhar--; return r.destroy(); } const a = arquivos.get(f[1]); return a ? r.end(a) : r.writeHead(404).end(); }
    const [, token, metodo] = /^\/bot([^/]+)\/(\w+)/.exec(q.url) || []; e.chamadas[metodo] = (e.chamadas[metodo] || 0) + 1; const ok = (result) => r.setHeader("content-type", "application/json").end(JSON.stringify({ ok: true, result })), nao = (c, d, p) => r.writeHead(c).end(JSON.stringify({ ok: false, error_code: c, description: d, parameters: p }));
    if (token !== e.token) return nao(401, "Unauthorized");
    if (metodo === "sendDocument") { if (e.falhar > 0) { e.falhar--; return r.destroy(); } if (e.limitar > 0) { e.limitar--; return nao(429, "Too Many Requests", { retry_after: 1 }); } const fd = await new Response(b, { headers: { "content-type": q.headers["content-type"] } }).formData(), d = fd.get("document"), buf = Buffer.from(await d.arrayBuffer()); if (buf.length > 50e6) return nao(413, "Too Large"); const id = e.por(buf); return ok(nova({ document: { file_id: id, file_name: d.name, file_size: buf.length }, chat: fd.get("chat_id") })); }
    const c = b.length ? JSON.parse(b) : {}; if (metodo === "setMyCommands") e.comandos = c.commands;
    if (metodo === "getMe") return ok({ id: 1, username: "bau_teste_bot", first_name: "Baú teste" }); if (metodo === "getFile") { const a = arquivos.get(c.file_id); if (!a) return nao(400, "wrong file_id"); if (a.length > 20e6) return nao(400, "file is too big"); return ok({ file_path: c.file_id }); }
    if (metodo === "getChat") return ok({ id: -1001, type: "channel", title: "Meu depósito", pinned_message: fixada }); if (metodo === "getChatMember") return ok({ status: "administrator", can_post_messages: true, can_delete_messages: true }); if (metodo === "pinChatMessage") { fixada = mensagens.get(c.message_id); return ok(true); }
    if (metodo === "deleteMessages") { for (const i of c.message_ids) mensagens.delete(i); return ok(true); } if (metodo === "sendMessage") { if (c.chat_id === 7) { e.dono.push(c.text); e.teclas = c.reply_markup; } return ok(nova({ text: c.text })); }
    if (metodo === "getUpdates") { const fim = Date.now() + 700; for (;;) { const u = atualizacoes.filter((x) => x.update_id >= (c.offset || 0)); if (u.length || Date.now() > fim) return ok(u); await new Promise((x) => setTimeout(x, 40)); } } ok(true);
  });
  e.tocar = (data, de = 7) => atualizacoes.push({ update_id: ++seq, callback_query: { id: "q" + seq, from: { id: de }, data } }); e.canalPor = (de, status = "administrator") => atualizacoes.push({ update_id: ++seq, my_chat_member: { chat: { id: -1001, type: "channel", title: "Meu depósito" }, from: { id: de }, new_chat_member: { status } } });
  e.canal = () => atualizacoes.push({ update_id: ++seq, my_chat_member: { chat: { id: -1001, type: "channel", title: "Meu depósito" } } });
  e.abrir = () => new Promise((o) => s.listen(0, "127.0.0.1", () => o(`http://127.0.0.1:${s.address().port}`))); e.fechar = () => { s.closeAllConnections(); s.close(); }; return e;
}
