// Conversa com a Bot API. O bot é do dono, e o canal particular dele é o depósito.
import { agora, anotar, emitir, gravar, ler, novoId, Aviso } from "./banco.js";
import { abrir, guardar } from "./cifra.js";

const BASE = process.env.TG_API || "https://api.telegram.org";
export class ErroTelegram extends Error { constructor(m, codigo, espera) { super(m); this.codigo = codigo; this.espera = espera; } }
const segredo = () => { const t = ler("bot"); return t ? abrir(t.token) : null; };
export const canal = () => ler("canal");
export const pronto = () => !!(ler("bot") && canal());

// 20 mensagens por minuto é o limite do Telegram para um mesmo canal
let fichas = 18, medida = agora(), congelado = 0;
const saidas = []; export const ritmo = () => { while (saidas.length && saidas[0] < agora() - 60_000) saidas.shift(); return { usadas: saidas.length, max: 19, pausa: Math.max(0, congelado - agora()) }; };
async function vez() {
  for (;;) {
    const t = agora(); fichas = Math.min(18, fichas + ((t - medida) / 60000) * Number(process.env.POR_MINUTO || 19)); medida = t;
    if (t >= congelado && fichas >= 1) { fichas--; saidas.push(agora()); return; }
    await new Promise((r) => setTimeout(r, Math.max(congelado - t, 250)));
  }
}
async function chamar(token, metodo, corpo, tempo = 30_000) {
  let r;
  try { r = await fetch(`${BASE}/bot${token}/${metodo}`, { method: "POST", signal: AbortSignal.timeout(tempo), ...(corpo instanceof FormData ? { body: corpo } : { headers: { "content-type": "application/json" }, body: JSON.stringify(corpo || {}) }) }); }
  catch (e) { throw new ErroTelegram(e.name === "TimeoutError" ? "O Telegram demorou demais para responder." : "Não foi possível falar com o Telegram.", 0); }
  const j = await r.json().catch(() => ({}));
  if (j.ok) return j.result;
  const espera = j.parameters?.retry_after; if (espera) congelado = Math.max(congelado, agora() + espera * 1000 + 300);
  throw new ErroTelegram(j.description || `Resposta ${r.status} do Telegram`, j.error_code || r.status, espera);
}
export const api = (metodo, corpo, tempo) => { const t = segredo(); if (!t) throw new ErroTelegram("O bot ainda não foi ligado.", 0); return chamar(t, metodo, corpo, tempo); };

export async function mandar(buf, nome, legenda) {
  await vez(); const f = new FormData(); f.set("chat_id", String(canal().id)); f.set("disable_notification", "true"); f.set("disable_content_type_detection", "true"); if (legenda) f.set("caption", legenda); f.set("document", new Blob([buf]), nome);
  const m = await api("sendDocument", f, 300_000); const d = m.document || m.audio || m.video || m.animation; if (!d) throw new ErroTelegram("O Telegram não devolveu o arquivo.", 0);
  return { msg: m.message_id, arquivo: d.file_id };
}
export async function trazer(arquivo) {
  const f = await api("getFile", { file_id: arquivo }); let r;
  try { r = await fetch(`${BASE}/file/bot${segredo()}/${f.file_path}`, { signal: AbortSignal.timeout(180_000) }); } catch { throw new ErroTelegram("A descida do Telegram foi interrompida.", 0); }
  if (!r.ok) throw new ErroTelegram(`O Telegram recusou a descida (${r.status}).`, r.status);
  return Buffer.from(await r.arrayBuffer());
}
export const apagarMensagens = (ids) => api("deleteMessages", { chat_id: canal().id, message_ids: ids });

/* ---- ligação guiada: colar o token, pôr o bot no canal, confirmar ---- */
export async function ligarBot(token) {
  token = String(token || "").trim(); if (!/^\d{5,}:[\w-]{30,}$/.test(token)) throw new Aviso("Isto não parece um token do BotFather. Ele tem números, dois pontos e letras.");
  let eu; try { eu = await chamar(token, "getMe"); } catch (e) { throw new Aviso(e.codigo === 401 || e.codigo === 404 ? "O Telegram não reconheceu este token." : e.message); }
  const antes = ler("bot"); if (antes && antes.id !== eu.id && canal() && ler("temArquivos")) throw new Aviso("Já há arquivos guardados pelo bot atual, e só ele consegue lê-los. Cole o token do mesmo bot.", 409);
  await chamar(token, "deleteWebhook", {}).catch(() => {});
  gravar("bot", { id: eu.id, usuario: eu.username, nome: eu.first_name, token: guardar(token), desde: agora() }); if (!ler("codigo")) gravar("codigo", novoId(6));
  anotar("Bot ligado", "@" + eu.username); emitir("telegram"); await menu(token); ouvirTelegram(); return situacao();
}
export const menu = (t) => chamar(t || segredo(), "setMyCommands", { commands: [["buscar", "Achar um arquivo e receber aqui"], ["ultimos", "Os arquivos mais novos"], ["espaco", "Quanto há guardado"], ["ajuda", "O que eu sei fazer"]].map(([command, description]) => ({ command, description })) }).catch(() => {});
export async function mandarArquivo(buf, nome, mime) { const f = new FormData(); f.set("chat_id", String(ler("dono").id)); f.set("document", new Blob([buf], { type: mime || "application/octet-stream" }), nome); return api("sendDocument", f, 300_000); }
/** Recado no Telegram do dono, só dos tipos que ele deixou ligados. */
export async function avisar(tipo, text) { const d = ler("dono"); if (!d || !ler("bot") || !ler("avisos", { falha: true, acesso: true })[tipo]) return false; try { await api("sendMessage", { chat_id: d.id, text }); return true; } catch (e) { console.error("recado:", e.message); return false; } }
export async function usarCanal(id) {
  const c = await api("getChat", { chat_id: id }).catch(() => { throw new Aviso("O bot não enxerga este canal. Confira se ele é administrador."); });
  if (c.type !== "channel" && c.type !== "supergroup") throw new Aviso("Use um canal particular, não uma conversa.");
  if (c.username) throw new Aviso("Este canal é público. Use um canal particular.");
  const eu = await api("getChatMember", { chat_id: id, user_id: ler("bot").id }); if (eu.status !== "administrator" && eu.status !== "creator") throw new Aviso("O bot ainda não é administrador deste canal.");
  if (c.type === "channel" && eu.can_post_messages === false) throw new Aviso("Dê ao bot a permissão de publicar mensagens.");
  const atual = canal(); if (atual && String(atual.id) !== String(c.id) && ler("temArquivos")) throw new Aviso("Já há arquivos no canal atual. Trocar de canal deixaria todos sem endereço.", 409);
  const m = await api("sendMessage", { chat_id: id, text: "Baú ligado a este canal. Não apague as mensagens daqui: cada uma guarda uma parte dos seus arquivos.", disable_notification: true });
  gravar("canal", { id: c.id, nome: c.title, apaga: eu.can_delete_messages !== false, aviso: m.message_id, desde: agora() }); gravar("candidatos", null);
  anotar("Canal ligado", c.title); emitir("telegram"); return situacao();
}
export async function desligar() { if (ler("temArquivos")) throw new Aviso("Há arquivos guardados. Apague-os de vez antes de desligar o Telegram.", 409); falha = null; for (const k of ["bot", "canal", "candidatos", "dono", "codigo", "ultimo"]) gravar(k, null); emitir("telegram"); }
export function situacao() { const b = ler("bot"), c = canal(); return { bot: b && { usuario: b.usuario, nome: b.nome, desde: b.desde }, canal: c && { nome: c.nome, apaga: c.apaga, desde: c.desde }, avisos: ler("avisos", { falha: true, acesso: true }), candidatos: ler("candidatos", []).map(({ id, nome, publico }) => ({ id, nome, publico })), dono: ler("dono") && { nome: ler("dono").nome }, codigo: b && !ler("dono") ? ler("codigo") : null, falha }; }

/* ---- o bot escuta: canal novo, vínculo do dono e arquivos mandados pelo celular ---- */
let receber = async () => {}, comandar = async () => ({ text: "" }), entregar = async () => {}, escutando = false, falha = null;
export const aoReceber = (f) => (receber = f), aoComandar = (c, e) => { comandar = c; entregar = e; };
export async function ouvirTelegram() {
  if (escutando) return; escutando = true; let espera = 1000;
  while (ler("bot")) {
    try {
      const l = await api("getUpdates", { offset: (ler("ultimo") || 0) + 1, timeout: 45, allowed_updates: ["message", "my_chat_member", "channel_post", "callback_query"] }, 60_000);
      if (falha) { falha = null; emitir("telegram"); } espera = 1000;
      for (const u of l) { gravar("ultimo", u.update_id); await tratar(u).catch((e) => console.error("telegram:", e.message)); }
    } catch (e) { const nova = e.codigo === 409 ? "Outro programa está usando este bot. Crie um bot só para o Baú." : e.codigo === 401 ? "O token do bot foi trocado ou revogado." : e.message; if (nova !== falha) { falha = nova; emitir("telegram"); } await new Promise((r) => setTimeout(r, espera)); espera = Math.min(espera * 2, 60_000); }
  }
  escutando = false;
}
const candidato = (c, por) => { if (canal() || !["channel", "supergroup"].includes(c.type)) return; const l = ler("candidatos", []).filter((x) => x.id !== c.id); gravar("candidatos", [{ id: c.id, nome: c.title, publico: !!c.username, por: por || null }, ...l].slice(0, 5)); emitir("telegram"); };
/** Canal posto pelo próprio dono entra sem mais perguntas. De outra pessoa, fica esperando a confirmação na tela. */
async function sozinho() { const d = ler("dono"), c = d && !canal() && ler("candidatos", []).find((x) => x.por === d.id && !x.publico); if (!c) return; try { await usarCanal(c.id); await avisar("falha", "Canal ligado. Já pode enviar arquivos pelo Baú."); } catch (e) { if (!(e instanceof Aviso)) throw e; } }
async function tratar(u) {
  if (u.my_chat_member) {
    const x = u.my_chat_member, st = x.new_chat_member?.status; if (st && !["administrator", "member"].includes(st)) { gravar("candidatos", ler("candidatos", []).filter((c) => c.id !== x.chat.id)); if (canal() && String(canal().id) === String(x.chat.id)) { falha = "O bot saiu do canal. Ponha-o de volta como administrador."; void avisar("falha", falha); } emitir("telegram"); return; }
    candidato(x.chat, x.from?.id); return sozinho();
  }
  if (u.callback_query) {
    const q = u.callback_query, dono = ler("dono"); if (!dono || q.from.id !== dono.id) return; const id = /^p:([\w-]+)$/.exec(q.data || "")?.[1]; await api("answerCallbackQuery", { callback_query_id: q.id, text: "Buscando" }).catch(() => {}); if (!id) return; try { await entregar(id); } catch (e) { await api("sendMessage", { chat_id: dono.id, text: e.message }); } return;
  }
  if (u.channel_post) return candidato(u.channel_post.chat);
  const m = u.message; if (!m || m.chat.type !== "private") return; const dono = ler("dono"), responde = (text) => api("sendMessage", { chat_id: m.chat.id, text, reply_parameters: { message_id: m.message_id } });
  if (!dono) { if (ler("codigo") && m.text?.trim() === `/start ${ler("codigo")}`) { gravar("dono", { id: m.from.id, nome: m.from.first_name }); gravar("codigo", null); anotar("Telegram do dono ligado", m.from.first_name); emitir("telegram"); await sozinho(); return responde(canal() ? "Pronto. Mande um arquivo de até 20 MB e ele aparece em Recebidos do Telegram. Use /buscar para achar o que já está guardado." : "Conta ligada. Agora crie um canal particular e me ponha como administrador: eu reconheço sozinho."); } return; }
  if (m.from.id !== dono.id) return;
  const foto = m.photo?.at(-1), d = m.document || m.video || m.audio || m.voice || m.animation || foto; if (!d) return m.text ? api("sendMessage", { chat_id: m.chat.id, ...(await comandar(m.text.startsWith("/") ? m.text : "/buscar " + m.text)) }) : undefined; if (!canal()) return responde("Falta ligar o canal antes de guardar.");
  if ((d.file_size || 0) > 20_000_000) return responde("Este passa de 20 MB, o limite que o Telegram deixa um bot baixar. Envie pelo site.");
  const data = new Date(m.date * 1000).toISOString().slice(0, 19).replace("T", " ").replaceAll(":", "."), nome = d.file_name || (foto ? `Foto ${data}.jpg` : m.voice ? `Voz ${data}.ogg` : `Arquivo ${data}.${(d.mime_type || "").split("/")[1] || "bin"}`);
  try { await receber(await trazer(d.file_id), nome, d.mime_type || (foto ? "image/jpeg" : "")); await responde("Guardado em Recebidos do Telegram."); } catch (e) { await responde("Não consegui guardar: " + e.message); }
}
