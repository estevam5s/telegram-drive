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
async function vez() {
  for (;;) {
    const t = agora(); fichas = Math.min(18, fichas + ((t - medida) / 60000) * Number(process.env.POR_MINUTO || 19)); medida = t;
    if (t >= congelado && fichas >= 1) { fichas--; return; }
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
  anotar("Bot ligado", "@" + eu.username); emitir("telegram"); ouvirTelegram(); return situacao();
}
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
export async function desligar() { if (ler("temArquivos")) throw new Aviso("Há arquivos guardados. Apague-os de vez antes de desligar o Telegram.", 409); for (const k of ["bot", "canal", "candidatos", "dono", "codigo", "ultimo"]) gravar(k, null); emitir("telegram"); }
export function situacao() { const b = ler("bot"), c = canal(); return { bot: b && { usuario: b.usuario, nome: b.nome, desde: b.desde }, canal: c && { nome: c.nome, apaga: c.apaga, desde: c.desde }, candidatos: ler("candidatos", []), dono: ler("dono") && { nome: ler("dono").nome }, codigo: b && !ler("dono") ? ler("codigo") : null, falha }; }

/* ---- o bot escuta: canal novo, vínculo do dono e arquivos mandados pelo celular ---- */
let receber = async () => {}, escutando = false, falha = null;
export const aoReceber = (f) => (receber = f);
export async function ouvirTelegram() {
  if (escutando) return; escutando = true; let espera = 1000;
  while (ler("bot")) {
    try {
      const l = await api("getUpdates", { offset: (ler("ultimo") || 0) + 1, timeout: 45, allowed_updates: ["message", "my_chat_member", "channel_post"] }, 60_000);
      if (falha) { falha = null; emitir("telegram"); } espera = 1000;
      for (const u of l) { gravar("ultimo", u.update_id); await tratar(u).catch((e) => console.error("telegram:", e.message)); }
    } catch (e) { const nova = e.codigo === 409 ? "Outro programa está usando este bot. Crie um bot só para o Baú." : e.codigo === 401 ? "O token do bot foi trocado ou revogado." : e.message; if (nova !== falha) { falha = nova; emitir("telegram"); } await new Promise((r) => setTimeout(r, espera)); espera = Math.min(espera * 2, 60_000); }
  }
  escutando = false;
}
const candidato = (c) => { if (canal() || !["channel", "supergroup"].includes(c.type)) return; const l = ler("candidatos", []).filter((x) => x.id !== c.id); gravar("candidatos", [{ id: c.id, nome: c.title, publico: !!c.username }, ...l].slice(0, 5)); emitir("telegram"); };
async function tratar(u) {
  if (u.my_chat_member) return candidato(u.my_chat_member.chat);
  if (u.channel_post) return candidato(u.channel_post.chat);
  const m = u.message; if (!m || m.chat.type !== "private") return; const dono = ler("dono"), responde = (text) => api("sendMessage", { chat_id: m.chat.id, text, reply_parameters: { message_id: m.message_id } });
  if (!dono) { if (ler("codigo") && m.text?.trim() === `/start ${ler("codigo")}`) { gravar("dono", { id: m.from.id, nome: m.from.first_name }); gravar("codigo", null); anotar("Telegram do dono ligado", m.from.first_name); emitir("telegram"); return responde("Pronto. Mande qualquer arquivo de até 20 MB aqui e ele aparece na pasta Recebidos do Telegram."); } return; }
  if (m.from.id !== dono.id) return;
  const foto = m.photo?.at(-1), d = m.document || m.video || m.audio || m.voice || m.animation || foto; if (!d) return m.text?.startsWith("/") ? responde("Mande um arquivo de até 20 MB e eu guardo no Baú.") : undefined;
  if ((d.file_size || 0) > 20_000_000) return responde("Este passa de 20 MB, o limite que o Telegram deixa um bot baixar. Envie pelo site.");
  const data = new Date(m.date * 1000).toISOString().slice(0, 19).replace("T", " ").replaceAll(":", "."), nome = d.file_name || (foto ? `Foto ${data}.jpg` : m.voice ? `Voz ${data}.ogg` : `Arquivo ${data}.${(d.mime_type || "").split("/")[1] || "bin"}`);
  try { await receber(await trazer(d.file_id), nome, d.mime_type || (foto ? "image/jpeg" : "")); await responde("Guardado em Recebidos do Telegram."); } catch (e) { await responde("Não consegui guardar: " + e.message); }
}
