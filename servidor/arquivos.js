// Pastas e arquivos: tudo o que a tela faz com eles.
import { createReadStream, existsSync, renameSync, rmSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { Aviso, MINI, TMP, agora, anotar, emitir, junto, novoId, roda, simples, todos, um } from "./banco.js";
import * as dep from "./deposito.js";

const FAMILIAS = [["imagem", /^image\//], ["video", /^video\//], ["audio", /^audio\//], ["pdf", /^application\/pdf$/], ["texto", /^text\/|json|xml|javascript|typescript|yaml|x-sh|toml/], ["documento", /word|excel|powerpoint|officedocument|opendocument|rtf|epub/], ["pacote", /zip|rar|7z|tar|gzip|compressed|x-bzip|x-xz|disk-image|java-archive|android/]];
const POR_FIM = { md: "text/markdown", ts: "text/typescript", tsx: "text/typescript", jsx: "text/javascript", js: "text/javascript", mjs: "text/javascript", cjs: "text/javascript", json: "application/json", css: "text/css", html: "text/html", htm: "text/html", py: "text/x-python", aft: "text/x-aft", rb: "text/x-ruby", go: "text/x-go", rs: "text/x-rust", java: "text/x-java", kt: "text/x-kotlin", swift: "text/x-swift", c: "text/x-c", h: "text/x-c", cpp: "text/x-c", cs: "text/x-csharp", php: "text/x-php", sql: "text/x-sql", sh: "text/x-sh", yml: "text/yaml", yaml: "text/yaml", toml: "text/toml", ini: "text/plain", env: "text/plain", log: "text/plain", csv: "text/csv", txt: "text/plain", srt: "text/plain", vue: "text/plain", astro: "text/plain", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", heic: "image/heic", bmp: "image/bmp", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", mkv: "video/x-matroska", webm: "video/webm", avi: "video/x-msvideo", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", flac: "audio/flac", opus: "audio/ogg", pdf: "application/pdf", zip: "application/zip", rar: "application/vnd.rar", "7z": "application/x-7z-compressed", tar: "application/x-tar", gz: "application/gzip", tgz: "application/gzip", dmg: "application/x-apple-diskimage", apk: "application/vnd.android.package-archive", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", odt: "application/vnd.oasis.opendocument.text", epub: "application/epub+zip", ttf: "font/ttf", otf: "font/otf", woff2: "font/woff2" };
export const mimeDe = (nome, dado) => POR_FIM[nome.split(".").pop().toLowerCase()] || (/^[\w.+-]+\/[\w.+-]+$/.test(dado || "") ? dado : "application/octet-stream");
export const familiaDe = (m) => FAMILIAS.find(([, r]) => r.test(m))?.[0] || "outro";

export function nomeLimpo(n) { n = String(n ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[/\\]/g, "-").trim(); if (!n || n === "." || n === "..") throw new Aviso("Escreva um nome."); while (Buffer.byteLength(n) > 240) n = n.slice(0, -1); return n; }
export const no = (id) => { const n = um("select * from nos where id=?", String(id)); if (!n) throw new Aviso("Este item não existe mais.", 404); return n; };
export const pasta = (id) => { if (id == null || id === "" || id === "raiz") return null; const n = no(id); if (n.tipo !== "pasta") throw new Aviso("O destino não é uma pasta."); if (n.lixo) throw new Aviso("Esta pasta está na lixeira."); return n.id; };
const irmao = (pai, nome, fora = "") => um("select * from nos where pai is ? and lixo is null and nome=? and id<>?", pai, nome, fora);
export function nomeLivre(pai, nome, fora = "") { if (!irmao(pai, nome, fora)) return nome; const p = nome.lastIndexOf("."), b = p > 0 ? nome.slice(0, p) : nome, f = p > 0 ? nome.slice(p) : ""; for (let i = 2; ; i++) { const t = `${b} (${i})${f}`; if (!irmao(pai, t, fora)) return t; } }

const estadoDe = (n) => (n.versao ? um("select estado,local from versoes where id=?", n.versao)?.estado || "pronto" : "pronto");
export function mostra(n) {
  const s = { id: n.id, pai: n.pai, tipo: n.tipo, nome: n.nome, cor: n.cor, favorito: !!n.favorito, etiquetas: JSON.parse(n.etiquetas), criado: n.criado, mudado: n.mudado, lixo: n.lixo };
  if (n.tipo === "arquivo") Object.assign(s, { tamanho: n.tamanho, mime: n.mime, familia: n.familia, versao: n.versao, estado: estadoDe(n), mini: !!n.versao && existsSync(join(MINI, n.versao)) });
  else s.itens = um("select count(*) n from nos where pai=? and lixo is null", n.id).n;
  return s;
}
export const caminho = (id) => { const l = []; for (let n = id && um("select id,nome,pai from nos where id=?", id), i = 0; n && i < 200; n = n.pai && um("select id,nome,pai from nos where id=?", n.pai), i++) l.unshift({ id: n.id, nome: n.nome }); return l; };
export const dentroDe = (id) => todos("with recursive d(id) as(select ? union all select n.id from nos n join d on n.pai=d.id) select n.* from nos n join d on d.id=n.id", id);
export const contem = (raiz, id) => { for (let n = um("select id,pai from nos where id=?", id), i = 0; n && i < 200; n = n.pai && um("select id,pai from nos where id=?", n.pai), i++) if (n.id === raiz) return true; return false; };

const ORDENS = { nome: "nome collate nocase", mudado: "mudado", tamanho: "tamanho", tipo: "familia,nome collate nocase" };
export function listar(id, { ordem = "nome", sentido = "asc" } = {}) {
  const p = id === "raiz" || !id ? null : no(id).id, o = ORDENS[ordem] || ORDENS.nome, d = sentido === "desc" ? "desc" : "asc";
  return { pasta: p && mostra(no(p)), caminho: caminho(p), itens: todos(`select * from nos where pai is ? and lixo is null order by tipo desc,${o} ${d} limit 5000`, p).map(mostra) };
}
export function procurar({ q = "", familia, etiqueta, dentro, de, ate, dias, maior, limite = 300 }) {
  const c = ["n.lixo is null"], a = []; for (const p of simples(q).split(/\s+/).filter(Boolean).slice(0, 8)) { c.push("(n.busca like ? escape '\\')"); a.push(`%${p.replace(/[\\%_]/g, "\\$&")}%`); }
  if (familia === "pasta") c.push("n.tipo='pasta'"); else if (familia) { c.push("n.familia=?"); a.push(String(familia)); } if (etiqueta) { c.push("exists(select 1 from json_each(n.etiquetas) where value=?)"); a.push(String(etiqueta)); }
  if (Number(dias) > 0) { c.push("n.mudado>=?"); a.push(agora() - Number(dias) * 864e5); } if (de) { c.push("n.mudado>=?"); a.push(Number(de)); } if (ate) { c.push("n.mudado<=?"); a.push(Number(ate)); } if (maior) { c.push("n.tamanho>=?"); a.push(Number(maior)); }
  let l = todos(`select * from nos n where ${c.join(" and ")} order by n.tipo desc,n.mudado desc limit ${Math.min(Number(limite) || 300, 1000)}`, ...a); if (dentro && dentro !== "raiz") l = l.filter((n) => contem(dentro, n.id) && n.id !== dentro);
  const alvo = simples(q).trim(), peso = (n) => { const x = simples(n.nome); return !alvo || x === alvo ? 0 : x.startsWith(alvo) ? 1 : x.includes(alvo) ? 2 : 3; }; l.sort((x, y) => peso(x) - peso(y));
  return { itens: l.map((n) => ({ ...mostra(n), onde: caminho(n.pai).map((x) => x.nome).join(" / ") })) };
}
const lista = (sql, ...a) => ({ itens: todos(sql, ...a).map((n) => ({ ...mostra(n), onde: caminho(n.pai).map((x) => x.nome).join(" / ") })) });
export const secao = { recentes: () => lista("select * from nos where tipo='arquivo' and lixo is null order by max(mudado,coalesce(visto,0)) desc limit 100"), favoritos: () => lista("select * from nos where favorito=1 and lixo is null order by tipo desc,nome collate nocase"), fotos: () => lista("select * from nos where familia in('imagem','video') and lixo is null order by mudado desc limit 2000"), lixeira: () => lista("select n.* from nos n left join nos p on p.id=n.pai where n.lixo is not null and (p.id is null or p.lixo is null or p.lixo<>n.lixo) order by n.lixo desc"), etiquetas: () => todos("select value nome,count(*) n from nos,json_each(nos.etiquetas) where lixo is null group by value order by value") };

export function criarPasta(pai, nome) { pai = pasta(pai); nome = nomeLimpo(nome); if (irmao(pai, nome)) throw new Aviso("Já existe um item com este nome aqui.", 409); return novaPasta(pai, nome); }
function novaPasta(pai, nome) { const id = novoId(), t = agora(); roda("insert into nos(id,pai,tipo,nome,busca,criado,mudado) values(?,?,'pasta',?,?,?,?)", id, pai, nome, simples(nome), t, t); emitir("pasta", { id: pai }); return mostra(no(id)); }
/** Garante uma sequência de pastas ("a/b/c") e devolve a última. É o que o envio de pastas usa. */
export const abrirCaminho = (pai, partes) => junto(() => { for (const x of partes.slice(0, 60)) { const nome = nomeLimpo(x), j = irmao(pai, nome); pai = j?.tipo === "pasta" ? j.id : novaPasta(pai, j ? nomeLivre(pai, nome) : nome).id; } return pai; });
export function mudar(id, d) {
  const n = no(id), t = agora();
  if (d.nome !== undefined) { const nome = nomeLimpo(d.nome); if (irmao(n.pai, nome, n.id)) throw new Aviso("Já existe um item com este nome aqui.", 409); const mime = n.tipo === "arquivo" ? mimeDe(nome, n.mime) : ""; roda("update nos set nome=?,busca=?,mime=?,familia=?,mudado=? where id=?", nome, simples(`${nome} ${n.descricao}`), mime, mime && familiaDe(mime), t, id); anotar("Renomeou", `${n.nome} para ${nome}`, id); }
  if (d.favorito !== undefined) roda("update nos set favorito=? where id=?", d.favorito ? 1 : 0, id);
  if (d.cor !== undefined) roda("update nos set cor=? where id=?", /^#[0-9a-f]{6}$/i.test(d.cor || "") ? d.cor : null, id);
  if (d.descricao !== undefined) { const x = String(d.descricao).slice(0, 2000); roda("update nos set descricao=?,busca=? where id=?", x, simples(`${no(id).nome} ${x}`), id); }
  if (Array.isArray(d.etiquetas)) roda("update nos set etiquetas=? where id=?", JSON.stringify([...new Set(d.etiquetas.map((e) => String(e).trim().slice(0, 40)).filter(Boolean))].slice(0, 20)), id);
  emitir("pasta", { id: n.pai }); return detalhe(id);
}
export function detalhe(id) { const n = no(id), s = { ...mostra(n), descricao: n.descricao, caminho: caminho(n.pai), links: um("select count(*) n from links where no=?", id).n }; if (n.tipo === "arquivo") s.versoes = todos("select id,tamanho,criada,estado,sha,conferida from versoes where no=? order by criada desc,rowid desc", id).map((v) => ({ ...v, atual: v.id === n.versao, partes: um("select count(*) n from trechos where versao=?", v.id).n })); else { const l = dentroDe(id).filter((x) => x.tipo === "arquivo" && !x.lixo); s.total = { arquivos: l.length, bytes: l.reduce((a, x) => a + x.tamanho, 0) }; } return s; }
export function mover(ids, destino) { destino = pasta(destino); const l = ids.map(no); for (const n of l) if (destino && n.tipo === "pasta" && contem(n.id, destino)) throw new Aviso(`A pasta ${n.nome} não cabe dentro dela mesma.`); junto(() => { for (const n of l) if (n.pai !== destino) { const nome = nomeLivre(destino, n.nome, n.id); roda("update nos set pai=?,nome=?,busca=?,mudado=? where id=?", destino, nome, simples(`${nome} ${n.descricao}`), agora(), n.id); emitir("pasta", { id: n.pai }); } }); anotar("Moveu", l.length === 1 ? l[0].nome : `${l.length} itens`); emitir("pasta", { id: destino }); return { ok: true }; }
/** Cópia sem novo envio: a versão nova aponta para as mesmas partes guardadas. */
export function copiar(ids, destino) {
  destino = pasta(destino); const l = ids.map(no); for (const n of l) if (destino && n.tipo === "pasta" && contem(n.id, destino)) throw new Aviso(`A pasta ${n.nome} não pode ser copiada para dentro dela mesma.`);
  const vai = (n, pai, nome) => { const id = novoId(), t = agora(); if (n.tipo === "pasta") { roda("insert into nos(id,pai,tipo,nome,busca,cor,criado,mudado) values(?,?,'pasta',?,?,?,?,?)", id, pai, nome, simples(nome), n.cor, t, t); for (const f of todos("select * from nos where pai=? and lixo is null", n.id)) vai(f, id, f.nome); return; } const v = um("select * from versoes where id=?", n.versao); if (v && v.estado !== "pronto") throw new Aviso(`${n.nome} ainda está subindo. Copie depois que terminar.`, 409); roda("insert into nos(id,pai,tipo,nome,busca,etiquetas,criado,mudado) values(?,?,'arquivo',?,?,?,?,?)", id, pai, nome, simples(nome), n.etiquetas, t, t); clonar(v, id, n.mime); };
  junto(() => l.forEach((n) => vai(n, destino, nomeLivre(destino, n.nome)))); anotar("Copiou", l.length === 1 ? l[0].nome : `${l.length} itens`); emitir("pasta", { id: destino }); return { ok: true };
}
function clonar(v, noId, mime) { const id = novoId(12); roda("insert into versoes(id,no,tamanho,sha,mime,criada,estado,local) values(?,?,?,?,?,?,'pronto',0)", id, noId, v.tamanho, v.sha, mime, agora()); roda("insert into trechos select ?,n,objeto,ini,tam from trechos where versao=?", id, v.id); atual(noId, id, v.tamanho, mime); mini(id, v.id); return id; }
const mini = (novo, velho) => { if (existsSync(join(MINI, velho))) import("node:fs").then((f) => f.copyFile(join(MINI, velho), join(MINI, novo), () => {})); };
const atual = (n, v, tam, mime) => roda("update nos set versao=?,tamanho=?,mime=?,familia=?,mudado=? where id=?", v, tam, mime, familiaDe(mime), agora(), n);

export function jogarFora(ids) { const t = agora(), l = ids.map(no); junto(() => { for (const n of l) if (!n.lixo) for (const x of dentroDe(n.id)) if (!x.lixo) roda("update nos set lixo=? where id=?", t, x.id); }); anotar("Mandou para a lixeira", l.length === 1 ? l[0].nome : `${l.length} itens`); for (const n of l) emitir("pasta", { id: n.pai }); return { ok: true }; }
export function restaurar(ids) { junto(() => { for (const n of ids.map(no)) if (n.lixo) { const p = n.pai && um("select lixo from nos where id=?", n.pai), pai = p && !p.lixo ? n.pai : null, nome = nomeLivre(pai, n.nome, n.id); for (const x of dentroDe(n.id)) if (x.lixo === n.lixo) roda("update nos set lixo=null where id=?", x.id); roda("update nos set pai=?,nome=?,busca=? where id=?", pai, nome, simples(`${nome} ${n.descricao}`), n.id); anotar("Restaurou", nome, n.id); } }); emitir("pasta", {}); return { ok: true }; }
export function apagarDeVez(ids) {
  const objetos = [], versoes = []; let n = 0;
  junto(() => { for (const id of ids) { const x = um("select * from nos where id=?", id); if (!x) continue; if (!x.lixo) throw new Aviso("Só dá para apagar de vez o que está na lixeira."); for (const y of dentroDe(id)) { n++; for (const v of todos("select id from versoes where no=?", y.id)) { versoes.push(v.id); for (const t of todos("select objeto from trechos where versao=?", v.id)) objetos.push(t.objeto); } } roda("delete from nos where id=?", id); } });
  for (const v of versoes) { rmSync(dep.local(v), { force: true }); rmSync(join(MINI, v), { force: true }); } dep.soltar(objetos); if (n) anotar("Apagou de vez", `${n} ${n === 1 ? "item" : "itens"}`); emitir("pasta", {}); return { apagados: n };
}
export const esvaziar = (antes = Infinity) => apagarDeVez(secao.lixeira().itens.filter((n) => n.lixo <= antes).map((n) => n.id));
export function apagarVersao(id, v) { const n = no(id); if (n.versao === v) throw new Aviso("Esta é a versão atual."); const o = todos("select t.objeto from trechos t join versoes x on x.id=t.versao where x.id=? and x.no=?", v, id).map((t) => t.objeto); roda("delete from versoes where id=? and no=?", v, id); rmSync(dep.local(v), { force: true }); rmSync(join(MINI, v), { force: true }); dep.soltar(o); return detalhe(id); }
export function voltarVersao(id, v) { const x = um("select * from versoes where id=? and no=?", v, id); if (!x) throw new Aviso("Versão não encontrada.", 404); atual(id, v, x.tamanho, no(id).mime); anotar("Voltou uma versão", no(id).nome, id); emitir("pasta", { id: no(id).pai }); return detalhe(id); }

/* ---------------- envio ---------------- */
const abertos = new Set(); export const provisorio = (id) => join(TMP, id);
export function abrirEnvio(d) {
  const tamanho = Number(d.tamanho); if (!Number.isSafeInteger(tamanho) || tamanho < 0) throw new Aviso("Tamanho inválido."); const e = dep.espaco(), reserva = Number(process.env.RESERVA_GB || 20) * 1e9; if (tamanho > e.livre - reserva) throw new Aviso("O servidor não tem espaço para receber este arquivo agora. Espere a fila descer.", 507);
  let pai = pasta(d.pai); const partes = String(d.caminho || "").split("/").filter(Boolean); const nome = nomeLimpo(d.nome); if (partes.length) pai = abrirCaminho(pai, partes);
  const j = irmao(pai, nome); if (d.pular && j?.tipo === "arquivo" && j.tamanho === tamanho && d.mudado && um("select 1 x from versoes where no=? and criada>=?", j.id, Number(d.mudado))) return { pulado: true, id: j.id };
  const id = novoId(12); roda("insert into envios(id,pai,nome,tamanho,mime,mudado,criado,modo) values(?,?,?,?,?,?,?,?)", id, pai, nome, tamanho, mimeDe(nome, d.mime), Number(d.mudado) || null, agora(), d.modo === "novo" ? "novo" : "versao"); return { envio: id, recebido: 0 };
}
export const envio = (id) => { const e = um("select * from envios where id=?", id); if (!e) throw new Aviso("Este envio não existe mais.", 404); return { ...e, recebido: existsSync(provisorio(id)) ? statSync(provisorio(id)).size : 0 }; };
export const travar = (id) => { if (abertos.has(id)) throw new Aviso("Este envio já está recebendo uma parte.", 409); abertos.add(id); return () => abertos.delete(id); };
export const cancelarEnvio = (id) => { rmSync(provisorio(id), { force: true }); roda("delete from envios where id=?", id); return { ok: true }; };
const somar = (arq) => new Promise((ok, ruim) => { const h = createHash("sha256"); createReadStream(arq).on("data", (p) => h.update(p)).on("end", () => ok(h.digest("hex"))).on("error", ruim); });
export async function concluirEnvio(id) {
  const e = envio(id); if (e.recebido !== e.tamanho) throw new Aviso("Faltam partes deste arquivo.", 409, { recebido: e.recebido }); const arq = provisorio(id); if (!e.tamanho && !existsSync(arq)) (await import("node:fs")).writeFileSync(arq, "");
  const r = await guardarArquivo(arq, { pai: e.pai, nome: e.nome, mime: e.mime, tamanho: e.tamanho, modo: e.modo }); roda("delete from envios where id=?", id); return r;
}
/** Recebe um arquivo do disco. Conteúdo repetido não sobe de novo: aponta para o que já está guardado. */
export async function guardarArquivo(arq, { pai = null, nome, mime, tamanho = statSync(arq).size, modo = "versao" }) {
  nome = nomeLimpo(nome); mime = mimeDe(nome, mime); const sha = await somar(arq); if (pai && !um("select 1 x from nos where id=? and lixo is null", pai)) pai = null;
  const j = modo === "versao" ? irmao(pai, nome) : null, velho = j?.tipo === "arquivo" ? j : null;
  if (velho && um("select sha from versoes where id=?", velho.versao)?.sha === sha) { rmSync(arq, { force: true }); return { ...mostra(velho), igual: true }; }
  const v = novoId(12); let id, repetido;
  junto(() => {
    const t = agora(); if (velho) id = velho.id; else { id = novoId(); nome = nomeLivre(pai, nome); roda("insert into nos(id,pai,tipo,nome,busca,criado,mudado) values(?,?,'arquivo',?,?,?,?)", id, pai, nome, simples(nome), t, t); }
    repetido = tamanho > 0 && um("select * from versoes where sha=? and tamanho=? and estado='pronto' limit 1", sha, tamanho); if (repetido) { clonar(repetido, id, mime); return; }
    renameSync(arq, dep.local(v)); roda("insert into versoes(id,no,tamanho,sha,mime,criada,estado,local) values(?,?,?,?,?,?,?,1)", v, id, tamanho, sha, mime, t, tamanho ? "fila" : "pronto"); atual(id, v, tamanho, mime);
  });
  if (repetido) rmSync(arq, { force: true }); else if (["imagem", "video"].includes(familiaDe(mime)) && mime !== "image/svg+xml") { await miniatura(v); }
  anotar(velho ? "Nova versão" : "Enviou", nome, id); emitir("pasta", { id: pai }); dep.acordar(300); return { ...mostra(no(id)), repetido: !!repetido };
}
let vezMini = Promise.resolve();
const miniatura = (v) => (vezMini = vezMini.then(async () => {
  const e = um("select mime from versoes where id=?", v), video = e?.mime.startsWith("video"), fim = join(MINI, v); if (!existsSync(dep.local(v))) return;
  const tira = (ext, ini) => new Promise((ok) => { const t = `${fim}.${ext}`; execFile("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-threads", "1", "-protocol_whitelist", "file", ...(ini ? ["-ss", ini] : []), "-i", dep.local(v), "-frames:v", "1", "-vf", "scale=480:480:force_original_aspect_ratio=decrease", ...(ext === "webp" ? ["-quality", "72"] : ["-pix_fmt", "yuvj420p", "-q:v", "4"]), t], { timeout: 25_000, killSignal: "SIGKILL" }, (erro) => { let deu = false; try { deu = !erro && existsSync(t) && statSync(t).size > 0; if (deu) renameSync(t, fim); else rmSync(t, { force: true }); } catch { /* sem miniatura */ } ok(deu); }); });
  // vídeo com menos de um segundo não tem quadro em 1 s; e nem todo ffmpeg grava WebP
  if (video && ((await tira("webp", "1")) || (await tira("webp")) || (await tira("jpg", "1")))) return; if (!video && (await tira("webp"))) return; await tira("jpg");
}));

export function numeros() {
  const g = um("select count(*) arquivos,coalesce(sum(tamanho),0) bytes from nos where tipo='arquivo' and lixo is null"), o = um("select count(*) n,coalesce(sum(tamanho),0) b from objetos where estado='pronto'");
  return { ...g, pastas: um("select count(*) n from nos where tipo='pasta' and lixo is null").n, lixo: um("select count(*) n,coalesce(sum(tamanho),0) b from nos where lixo is not null and tipo='arquivo'"), telegram: o, versoes: um("select coalesce(sum(tamanho),0) b from versoes").b, familias: todos("select familia,count(*) n,sum(tamanho) b from nos where tipo='arquivo' and lixo is null group by familia order by b desc"), maiores: todos("select * from nos where tipo='arquivo' and lixo is null order by tamanho desc limit 12").map((n) => ({ ...mostra(n), onde: caminho(n.pai).map((x) => x.nome).join(" / ") })), meses: todos("select strftime('%Y-%m',criada/1000,'unixepoch','-3 hours') mes,count(*) n,sum(tamanho) b from versoes group by mes order by mes desc limit 12").reverse(), fila: dep.fila(), disco: dep.espaco() };
}
export const repetidos = () => todos("select v.sha,v.tamanho,count(*) n from nos x join versoes v on v.id=x.versao where x.lixo is null and x.tamanho>0 group by v.sha,v.tamanho having n>1 order by v.tamanho*n desc limit 200").map((g) => ({ tamanho: g.tamanho, itens: todos("select x.* from nos x join versoes v on v.id=x.versao where v.sha=? and v.tamanho=? and x.lixo is null", g.sha, g.tamanho).map((n) => ({ ...mostra(n), onde: caminho(n.pai).map((c) => c.nome).join(" / ") })) }));
