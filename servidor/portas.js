// Quem entra: senha (scrypt), segundo fator opcional, sessões e chaves de API.
import { createHmac, randomBytes } from "node:crypto";
import { Aviso, agora, anotar, gravar, ler, novoId, roda, todos, um } from "./banco.js";
import { abrir, confere, guardar, novaSenha, resumo } from "./cifra.js";
const DIA = 864e5, DURA = 30 * DIA, faltas = new Map(); const seguro = (process.env.APP_URL || "").startsWith("https");
export const NOME = seguro ? "__Host-bau" : "bau";
function freio(ip) { const t = agora(), v = (k) => (faltas.get(k) || []).filter((x) => t - x < 9e5); if (v(ip).length >= 6 || v("*").length >= 40) throw new Aviso("Muitas tentativas. Espere 15 minutos.", 429); return () => { for (const k of [ip, "*"]) faltas.set(k, [...v(k), t]); if (faltas.size > 5000) faltas.clear(); }; }
const biscoito = (v, s) => `${NOME}=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${s}${seguro ? "; Secure" : ""}`;
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; const b32 = (b) => { let s = "", v = 0, n = 0; for (const x of b) { v = (v << 8) | x; n += 8; while (n >= 5) { s += B32[(v >> (n - 5)) & 31]; n -= 5; } v &= (1 << n) - 1; } return n ? s + B32[(v << (5 - n)) & 31] : s; };
const deB32 = (t) => { let v = 0, n = 0; const s = []; for (const c of t) { v = (v << 5) | B32.indexOf(c); n += 5; if (n >= 8) { s.push((v >> (n - 8)) & 255); n -= 8; } v &= (1 << n) - 1; } return Buffer.from(s); };
export function codigo(seg, passo = Math.floor(agora() / 30_000)) { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(passo)); const h = createHmac("sha1", deB32(seg)).update(m).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0"); }
function passa(seg, c, usar = true) { const p = Math.floor(agora() / 30_000); for (const x of [p, p - 1, p + 1]) if (codigo(seg, x) === String(c || "").replace(/\s/g, "")) { if (usar) { if ((ler("fatorPasso") || 0) >= x) return false; gravar("fatorPasso", x); } return true; } return false; }

export const temConta = () => !!ler("conta");
export function novoConvite() { const c = randomBytes(24).toString("base64url"); gravar("convite", { h: resumo(c), ate: agora() + 14 * DIA }); return c; }
export function aceitarConvite(c, senha, ip, agente) { const falta = freio(ip), v = ler("convite"); if (!v || v.ate < agora() || v.h !== resumo(String(c || ""))) { falta(); throw new Aviso("Este convite não vale mais. Peça outro.", 403); } forte(senha); gravar("conta", { senha: novaSenha(senha), desde: agora() }); gravar("convite", null); gravar("fator", null); roda("delete from sessoes"); anotar("Senha criada pelo convite"); return sessao(ip, agente); }
const forte = (s) => { s = String(s || ""); if (s.length < 10 || s.length > 200) throw new Aviso("A senha precisa ter 10 caracteres ou mais."); if (new Set(s).size < 5 || /^(\d+|[a-z]+)$/.test(s) && s.length < 14) throw new Aviso("Esta senha é fácil de adivinhar. Misture palavras, números ou sinais."); };
export function entrar(senha, cod, ip, agente) { const falta = freio(ip), c = ler("conta"); if (!confere(senha, c?.senha) || !c) { falta(); throw new Aviso("Senha incorreta.", 401); } const f = ler("fator"); if (f) { if (!cod) return { pedeCodigo: true }; if (!passa(abrir(f.segredo), cod)) { falta(); throw new Aviso("Código incorreto ou já usado.", 401); } } anotar("Entrou", String(ip)); return sessao(ip, agente); }
function sessao(ip, agente) { const t = randomBytes(32).toString("base64url"); roda("insert into sessoes values(?,?,?,?,?)", resumo(t), agora(), agora(), ip, String(agente || "").slice(0, 200)); roda("delete from sessoes where vista<?", agora() - DURA); return { cookie: biscoito(t, DURA / 1000) }; }
export function quem(req) {
  const b = /^Bearer (bau_[\w-]{40,})$/.exec(req.headers.authorization || ""); if (b) { const k = um("select id,nome,vista from chaves where id=?", resumo(b[1])); if (!k) return null; if (agora() - (k.vista || 0) > 6e4) roda("update chaves set vista=? where id=?", agora(), k.id); return { chave: k.nome }; }
  const t = (req.headers.cookie || "").split(/;\s*/).find((x) => x.startsWith(NOME + "="))?.slice(NOME.length + 1); if (!t) return null; const id = resumo(t), s = um("select * from sessoes where id=?", id); if (!s || agora() - s.vista > DURA) return null; if (agora() - s.vista > 6e4) roda("update sessoes set vista=? where id=?", agora(), id); return { sessao: id };
}
export const sair = (s) => { roda("delete from sessoes where id=?", s); return biscoito("", 0); };
export const sessoes = (atual) => todos("select id,criada,vista,ip,agente from sessoes order by vista desc").map((s) => ({ ...s, id: s.id.slice(0, 12), atual: s.id === atual }));
export const encerrar = (curto, atual) => { if (curto === "outras") roda("delete from sessoes where id<>?", atual); else roda("delete from sessoes where substr(id,1,12)=? and id<>?", curto, atual); return sessoes(atual); };
export function trocarSenha(velha, nova, atual, ip) { const falta = freio(ip); if (!confere(velha, ler("conta")?.senha)) { falta(); throw new Aviso("A senha atual não confere.", 403); } forte(nova); gravar("conta", { ...ler("conta"), senha: novaSenha(nova) }); roda("delete from sessoes where id<>?", atual); anotar("Trocou a senha"); return { ok: true }; }
export const fator = () => !!ler("fator");
export function comecarFator() { const s = b32(randomBytes(20)); gravar("fatorNovo", { segredo: guardar(s), ate: agora() + 9e5 }); return { segredo: s, endereco: `otpauth://totp/Ba%C3%BA?secret=${s}&issuer=Ba%C3%BA` }; }
export function ligarFator(c) { const n = ler("fatorNovo"); if (!n || n.ate < agora()) throw new Aviso("O tempo acabou. Comece de novo."); if (!passa(abrir(n.segredo), c, false)) throw new Aviso("O código não confere."); gravar("fator", { segredo: n.segredo, desde: agora() }); gravar("fatorNovo", null); anotar("Ligou o segundo fator"); return { ok: true }; }
export function desligarFator(senha, ip) { const falta = freio(ip); if (!confere(senha, ler("conta")?.senha)) { falta(); throw new Aviso("A senha não confere.", 403); } gravar("fator", null); anotar("Desligou o segundo fator"); return { ok: true }; }
export function novaChave(nome) { nome = String(nome || "").trim().slice(0, 60) || "Computador"; const t = "bau_" + randomBytes(32).toString("base64url"); roda("insert into chaves values(?,?,?,?,null)", resumo(t), nome, t.slice(-4), agora()); anotar("Criou uma chave", nome); return { chave: t }; }
export const chaves = () => todos("select substr(id,1,12) id,nome,fim,criada,vista from chaves order by criada desc"); export const apagarChave = (id) => { roda("delete from chaves where substr(id,1,12)=?", id); return chaves(); };
export { novoId };
