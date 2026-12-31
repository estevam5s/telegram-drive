// Links de compartilhamento: arquivo ou pasta, com senha, validade e limite de downloads.
import { createHmac, timingSafeEqual } from "node:crypto";
import { Aviso, agora, anotar, novoId, roda, todos, um } from "./banco.js";
import { chaveObjeto, confere, novaSenha } from "./cifra.js";
import * as arq from "./arquivos.js";
const erros = new Map();
export const doNo = (id) => todos("select * from links where no=? order by criado desc", id).map(ver);
export const todosLinks = () => todos("select l.*,n.nome,n.tipo,n.familia,n.tamanho from links l join nos n on n.id=l.no where n.lixo is null order by l.criado desc").map((l) => ({ ...ver(l), nome: l.nome, tipo: l.tipo, familia: l.familia, tamanho: l.tamanho }));
const ver = (l) => ({ id: l.id, no: l.no, senha: !!l.senha, expira: l.expira, maximo: l.maximo, usos: l.usos, visto: l.visto, criado: l.criado, vencido: (l.expira && l.expira < agora()) || (l.maximo && l.usos >= l.maximo) || false });
export function criar(no, d) { const n = arq.no(no); if (n.lixo) throw new Aviso("Este item está na lixeira."); const dias = Number(d.dias) || 0, max = Number(d.maximo) || 0, id = novoId(16); if (d.senha && String(d.senha).length < 4) throw new Aviso("A senha do link precisa ter 4 caracteres ou mais."); roda("insert into links(id,no,senha,expira,maximo,criado) values(?,?,?,?,?,?)", id, no, d.senha ? novaSenha(String(d.senha)) : null, dias > 0 ? agora() + Math.min(dias, 3650) * 864e5 : null, max > 0 ? Math.floor(max) : null, agora()); anotar("Criou um link", n.nome, no); return doNo(no); }
export const apagar = (id) => { roda("delete from links where id=?", id); return { ok: true }; };
export function abrir(id) { const l = um("select l.*,n.lixo from links l join nos n on n.id=l.no where l.id=?", String(id)); if (!l || l.lixo || (l.expira && l.expira < agora())) throw new Aviso("Este link não existe ou já venceu.", 404); if (l.maximo && l.usos >= l.maximo) throw new Aviso("Este link já atingiu o limite de downloads.", 410); return l; }
const prova = (l) => createHmac("sha256", chaveObjeto("link:" + l.id)).update(String(l.senha)).digest("base64url"); export const nomeProva = (id) => "bau_l_" + id;
export function liberado(l, req) { if (!l.senha) return true; const v = (req.headers.cookie || "").split(/;\s*/).find((x) => x.startsWith(nomeProva(l.id) + "="))?.slice(nomeProva(l.id).length + 1) || "", b = prova(l); return v.length === b.length && timingSafeEqual(Buffer.from(v), Buffer.from(b)); }
export function destravar(l, senha, ip) { const k = l.id + ip, t = agora(), e = (erros.get(k) || []).filter((x) => t - x < 9e5); if (e.length >= 8) throw new Aviso("Muitas tentativas. Espere 15 minutos.", 429); if (l.senha && !confere(senha, l.senha)) { erros.set(k, [...e, t]); if (erros.size > 5000) erros.clear(); throw new Aviso("Senha incorreta.", 401); } return `${nomeProva(l.id)}=${prova(l)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${(process.env.APP_URL || "").startsWith("https") ? "; Secure" : ""}`; }
/** O item pedido precisa estar dentro do que foi compartilhado, e fora da lixeira. */
export function alcance(l, id) { const n = arq.no(id || l.no); if (n.lixo || !arq.contem(l.no, n.id)) throw new Aviso("Este item não faz parte do link.", 404); return n; }
/** Conta um download. A conta e o limite andam juntos no banco, então dois pedidos ao mesmo tempo não passam do combinado. */
export const contar = (l) => { if (!roda("update links set usos=usos+1,visto=? where id=? and (maximo is null or usos<maximo)", agora(), l.id).changes) throw new Aviso("Este link já atingiu o limite de downloads.", 410); };
const comecou = new Map(); /** Quem já começou pode retomar do meio por seis horas sem gastar outro download. */
export function retoma(l, ip, id) { const k = `${l.id} ${ip} ${id}`, t = comecou.get(k); if (comecou.size > 5000) comecou.clear(); comecou.set(k, agora()); return !!t && agora() - t < 216e5; }
const publico = (n) => { const m = arq.mostra(n); return { id: m.id, tipo: m.tipo, nome: m.nome, tamanho: m.tamanho, mime: m.mime, familia: m.familia, itens: m.itens, mini: m.mini, mudado: m.mudado, dur: m.dur, titulo: m.titulo, artista: m.artista, album: m.album, l: m.l, a: m.a, paginas: m.paginas }; };
export function conteudoPublico(l, id) { const n = alcance(l, id), cam = arq.caminho(n.id), i = cam.findIndex((x) => x.id === l.no); return { item: publico(n), raiz: l.no, caminho: cam.slice(i), soBaixar: !!l.maximo, itens: n.tipo === "pasta" ? arq.listar(n.id).itens.map((x) => publico(arq.no(x.id))) : undefined, expira: l.expira }; }
