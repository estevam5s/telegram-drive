// O que há dentro de cada arquivo: capa, título, artista, duração, câmera, páginas. Lido uma vez e guardado com a versão.
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process"; import { open } from "node:fs/promises"; import { join } from "node:path"; import { inflateRawSync } from "node:zlib";
import { MINI, TMP, novoId } from "./banco.js";

// Só estes formatos passam pelo ffmpeg. Listas (HLS, concat) ficam fora: elas mandariam ler outros arquivos do disco.
const FORMATOS = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg,flv,asf,mp3,aac,flac,ogg,wav,aiff,ape,wv,caf,amr,image2,png_pipe,jpeg_pipe,webp_pipe,bmp_pipe,tiff_pipe,ico,gif,avif,jpegxl_pipe,jpegxl_anim,qoi_pipe,psd_pipe";
// os programas de fora não recebem as variáveis do servidor, onde mora a chave da cifra
const roda = (prog, args, tempo = 25_000) => new Promise((ok) => execFile(prog, args, { timeout: tempo, killSignal: "SIGKILL", maxBuffer: 4e6, env: { PATH: process.env.PATH, HOME: TMP, LANG: "C.UTF-8" } }, (e, sai) => ok(e ? null : String(sai))));
const ENTRA = ["-protocol_whitelist", "file", "-format_whitelist", FORMATOS], txt = (v, n = 200) => { const s = String(v ?? "").replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, n); return s || undefined; }, num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
const limpa = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** Reduz qualquer imagem (ou um quadro de vídeo) e grava como capa da versão. */
async function capa(de, v, { ini, fluxo } = {}) {
  const fim = join(MINI, v); for (const ext of ["webp", "jpg"]) {
    const t = `${fim}.${ext}`; await roda("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-threads", "1", ...ENTRA, ...(ini ? ["-ss", ini] : []), "-i", de, ...(fluxo !== undefined ? ["-map", `0:${fluxo}`] : []), "-an", "-frames:v", "1", "-vf", "scale=w='min(560,iw)':h='min(560,ih)':force_original_aspect_ratio=decrease", ...(ext === "webp" ? ["-quality", "76"] : ["-pix_fmt", "yuvj420p", "-q:v", "4"]), t]);
    try { if (existsSync(t) && statSync(t).size > 0) { renameSync(t, fim); return true; } rmSync(t, { force: true }); } catch { /* tenta o outro formato */ }
  } return false;
}
async function capaDe(buf, v) { const t = join(TMP, "c" + novoId(8)); writeFileSync(t, buf); try { return await capa(t, v); } finally { rmSync(t, { force: true }); } }

async function midia(arq, v, tipo) {
  const s = await roda("ffprobe", ["-v", "error", ...ENTRA, "-show_format", "-show_streams", "-of", "json", arq]); let d; try { d = JSON.parse(s); } catch { return {}; }
  const f = d.format || {}, tg = Object.fromEntries(Object.entries({ ...d.streams?.find((x) => x.codec_type === "audio")?.tags, ...f.tags }).map(([k, x]) => [k.toLowerCase(), x])), arte = (d.streams || []).find((x) => x.disposition?.attached_pic), img = (d.streams || []).find((x) => x.codec_type === "video" && !x.disposition?.attached_pic), som = (d.streams || []).find((x) => x.codec_type === "audio");
  const vira = Math.abs(img?.side_data_list?.find((x) => x.rotation !== undefined)?.rotation || 0) % 180 === 90, fps = /^(\d+)\/(\d+)$/.exec(img?.avg_frame_rate || "");
  const r = { formato: txt(f.format_long_name, 80), codec: txt(img?.codec_name, 20), l: num(vira ? img?.height : img?.width), a: num(vira ? img?.width : img?.height) };
  if (tipo !== "imagem") Object.assign(r, { dur: num(f.duration), taxa: num(f.bit_rate), fps: fps && Number(fps[2]) && tipo === "video" ? Math.round((fps[1] / fps[2]) * 100) / 100 || undefined : undefined, som: txt(som?.codec_name, 20), canais: num(som?.channels), hz: num(som?.sample_rate), titulo: txt(tg.title), artista: txt(tg.artist || tg.album_artist), album: txt(tg.album), autoria: txt(tg.composer), genero: txt(tg.genre, 80), faixa: txt(tg.track, 12), ano: /(\d{4})/.exec(tg.date || tg.year || "")?.[1], tirada: tipo === "video" ? txt(tg["com.apple.quicktime.creationdate"] || tg.creation_time, 40) : undefined, camera: txt([tg["com.apple.quicktime.make"], tg["com.apple.quicktime.model"]].filter(Boolean).join(" "), 80) });
  if (tipo === "audio") { if (arte) await capa(arq, v, { fluxo: arte.index }); } else if (tipo === "video") { if (!(arte && (await capa(arq, v, { fluxo: arte.index }))) && img) { const p = r.dur > 1.5 ? String(Math.min(r.dur * 0.1, 20).toFixed(2)) : undefined; (await capa(arq, v, { ini: p })) || (await capa(arq, v)); } } else await capa(arq, v);
  return r;
}

/* ---- dados da câmera ---- */
export function exif(b) {
  let p = b.indexOf("Exif\0\0"); if (p >= 0) p += 6; else { p = b.indexOf("eXIf"); if (p < 0) return {}; p += 4; } const le = b.toString("latin1", p, p + 2) === "II"; if (!le && b.toString("latin1", p, p + 2) !== "MM") return {};
  const u16 = (o) => (p + o + 2 <= b.length ? (le ? b.readUInt16LE(p + o) : b.readUInt16BE(p + o)) : 0), u32 = (o) => (p + o + 4 <= b.length ? (le ? b.readUInt32LE(p + o) : b.readUInt32BE(p + o)) : 0), frac = (o) => { const d = u32(o + 4); return d ? u32(o) / d : 0; };
  const pasta = (o) => { const r = {}; if (!o) return r; const n = Math.min(u16(o), 200); for (let i = 0; i < n; i++) { const e = o + 2 + i * 12, tag = u16(e), t = u16(e + 2), q = u32(e + 4), onde = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8][t] * q > 4 ? u32(e + 8) : e + 8; r[tag] = t === 2 ? b.toString("latin1", p + onde, Math.min(p + onde + Math.min(q, 200), b.length)).replace(/\0.*$/s, "") : t === 3 ? u16(onde) : t === 4 ? u32(onde) : t === 5 || t === 10 ? (q > 1 ? [0, 1, 2].map((k) => frac(onde + k * 8)) : frac(onde)) : undefined; } return r; };
  const a = pasta(u32(4)), e = pasta(a[0x8769]), g = pasta(a[0x8825]), grau = (x, ref) => (Array.isArray(x) ? Math.round((x[0] + x[1] / 60 + x[2] / 3600) * (/[SW]/.test(ref || "") ? -1 : 1) * 1e6) / 1e6 : undefined), lat = grau(g[2], g[1]), lon = grau(g[4], g[3]), marca = txt(a[0x10f], 40), modelo = txt(a[0x110], 60), quando = /^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)$/.exec(e[0x9003] || a[0x132] || ""), t = e[0x829a];
  return limpa({ camera: modelo && marca && !modelo.toLowerCase().startsWith(marca.toLowerCase().split(" ")[0]) ? `${marca} ${modelo}` : modelo || marca, lente: txt(e[0xa434], 80), tirada: quando ? `${quando[1]}-${quando[2]}-${quando[3]}T${quando[4]}` : undefined, abertura: num(e[0x829d]) && Math.round(e[0x829d] * 10) / 10, exposicao: num(t) && (t >= 0.4 ? `${Math.round(t * 10) / 10} s` : `1/${Math.round(1 / t)} s`), iso: num(e[0x8827]), foco: num(e[0x920a]) && Math.round(e[0x920a] * 10) / 10, programa: txt(a[0x131], 60), ...(lat !== undefined && lon !== undefined && (lat || lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : {}) });
}

/* ---- por dentro do zip, sem abrir o arquivo todo ---- */
/** `le(a, b)` devolve os bytes de a até b. Serve para o disco e para o que está no Telegram. */
export async function indiceZip(le, tamanho) {
  if (tamanho < 22) return null; const f = await le(Math.max(0, tamanho - 65557), tamanho - 1); let i = f.length - 22; while (i >= 0 && f.readUInt32LE(i) !== 0x06054b50) i--; if (i < 0) return null;
  const total = f.readUInt16LE(i + 10), tam = f.readUInt32LE(i + 12), de = f.readUInt32LE(i + 16); if (de === 0xffffffff || tam > 20e6 || de + tam > tamanho) return { grande: true, total, itens: [] };
  const c = tam ? await le(de, de + tam - 1) : Buffer.alloc(0), itens = []; for (let p = 0; p + 46 <= c.length && c.readUInt32LE(p) === 0x02014b50; ) { const a = c.readUInt16LE(p + 28), b = c.readUInt16LE(p + 30), k = c.readUInt16LE(p + 32); itens.push({ nome: c.toString("utf8", p + 46, p + 46 + a), tamanho: c.readUInt32LE(p + 24), modo: c.readUInt16LE(p + 10), junto: c.readUInt32LE(p + 20), em: c.readUInt32LE(p + 42) }); p += 46 + a + b + k; } return { total, itens };
}
async function tira(le, x, max = 12e6) { if (!x || x.junto > max || x.tamanho > max || !x.junto) return null; try { const c = await le(x.em, x.em + 29); if (c.readUInt32LE(0) !== 0x04034b50) return null; const de = x.em + 30 + c.readUInt16LE(26) + c.readUInt16LE(28), b = await le(de, de + x.junto - 1); return x.modo === 0 ? b : x.modo === 8 ? inflateRawSync(b, { maxOutputLength: max }) : null; } catch { return null; } }
const solta = (t) => txt(t?.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")), marca = (x, n) => solta(new RegExp(`<(?:\\w+:)?${n}(?:\\s[^>]*)?>([^<]{0,600})<`, "i").exec(x)?.[1]), IMG = /\.(jpe?g|png|webp|gif)$/i;
async function pacote(arq, v, tam, nome) {
  const h = await open(arq), le = async (a, b) => { const s = Buffer.alloc(Math.max(0, Math.min(b, tam - 1) - a + 1)); await h.read(s, 0, s.length, a); return s; };
  try {
    const z = await indiceZip(le, tam); if (!z || z.grande) return {}; const acha = (r) => z.itens.find((x) => r.test(x.nome)), texto = async (r) => (await tira(le, acha(r), 4e6))?.toString("utf8") || ""; const r = { itens: z.itens.filter((x) => !x.nome.endsWith("/")).length, aberto: num(z.itens.reduce((a, x) => a + x.tamanho, 0)) }; let foto;
    if (/\.epub$/i.test(nome)) { const o = acha(/\.opf$/i), x = await texto(/\.opf$/i), base = o?.nome.includes("/") ? o.nome.slice(0, o.nome.lastIndexOf("/") + 1) : "", id = /<meta[^>]*name="cover"[^>]*content="([^"]+)"/i.exec(x)?.[1], it = [...x.matchAll(/<item\s[^>]*>/gi)].map((m) => m[0]), c = it.find((m) => /properties="[^"]*cover-image/i.test(m)) || (id && it.find((m) => m.includes(`id="${id}"`))), href = c && /href="([^"]+)"/i.exec(c)?.[1]; let alvo = href && base + href; try { alvo = alvo && decodeURIComponent(alvo); } catch { /* fica como veio */ } foto = (alvo && z.itens.find((y) => y.nome === alvo)) || acha(/cover[^/]*\.(jpe?g|png)$/i); Object.assign(r, { titulo: marca(x, "title"), autor: marca(x, "creator"), editora: marca(x, "publisher"), idioma: marca(x, "language"), ano: /(\d{4})/.exec(marca(x, "date") || "")?.[1] }); }
    else if (/\.(docx|xlsx|pptx)$/i.test(nome)) { const c = await texto(/^docProps\/core\.xml$/), a = await texto(/^docProps\/app\.xml$/); foto = acha(/^docProps\/thumbnail\.(jpe?g|png)$/i); Object.assign(r, { titulo: marca(c, "title"), autor: marca(c, "creator"), paginas: num(marca(a, "Pages") || marca(a, "Slides")), palavras: num(marca(a, "Words")), programa: marca(a, "Application"), planilhas: /\.xlsx$/i.test(nome) ? z.itens.filter((x) => /^xl\/worksheets\/[^/]+\.xml$/.test(x.nome)).length || undefined : undefined }); }
    else if (/\.od[tsp]$/i.test(nome)) { const m = await texto(/^meta\.xml$/); foto = acha(/^Thumbnails\/thumbnail\.png$/); Object.assign(r, { titulo: marca(m, "title"), autor: marca(m, "creator") }); }
    else if (/\.apk$/i.test(nome)) foto = z.itens.filter((x) => /^res\/.*(ic_launcher|icon)[^/]*\.(png|webp)$/i.test(x.nome) && !/foreground|background/i.test(x.nome)).sort((a, b) => b.tamanho - a.tamanho)[0];
    else if (/\.cbz$/i.test(nome)) { const l = z.itens.filter((x) => IMG.test(x.nome)).sort((a, b) => a.nome.localeCompare(b.nome, "pt", { numeric: true })); r.paginas = l.length || undefined; foto = l[0]; }
    const b = await tira(le, foto); if (b) await capaDe(b, v); return r;
  } finally { await h.close(); }
}
async function pdf(arq, v) {
  const s = (await roda("pdfinfo", ["-enc", "UTF-8", arq], 15_000)) || "", c = (n) => txt(new RegExp(`^${n}:\\s+(.+)$`, "m").exec(s)?.[1]), t = join(TMP, "p" + novoId(8)); await roda("pdftoppm", ["-f", "1", "-l", "1", "-scale-to", "1000", "-png", "-singlefile", arq, t], 25_000);
  if (existsSync(`${t}.png`)) { await capa(`${t}.png`, v); rmSync(`${t}.png`, { force: true }); } return { titulo: c("Title"), autor: c("Author"), paginas: num(c("Pages")), programa: c("Creator") || c("Producer"), medida: c("Page size"), protegido: /^Encrypted:\s+yes/m.test(s) || undefined };
}
async function texto(arq, tam) { if (tam > 8e6) return {}; const t = readFileSync(arq, "utf8"); return { linhas: t ? t.split("\n").length : 0, palavras: num((t.match(/\S+/g) || []).length) }; }

export const temFicha = (familia, nome) => ["imagem", "video", "audio", "pdf", "texto", "livro"].includes(familia) || /\.(zip|docx|xlsx|pptx|od[tsp]|epub|apk|cbz|jar)$/i.test(nome);
/** Nunca derruba um envio: arquivo estranho fica só sem capa e sem ficha. */
export async function lerFicha(arq, v, { familia, nome, mime }) {
  try {
    const tam = statSync(arq).size; let r = {}; if (!tam) return r;
    if (mime === "image/svg+xml") { const s = readFileSync(arq, "utf8").slice(0, 4000), c = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(s); r = { formato: "Desenho vetorial", l: num(c?.[1]), a: num(c?.[2]) }; }
    else if (["imagem", "video", "audio"].includes(familia)) { r = await midia(arq, v, familia); if (familia === "imagem") { const h = await open(arq), b = Buffer.alloc(Math.min(tam, 512 * 1024)); await h.read(b, 0, b.length, 0); await h.close(); Object.assign(r, exif(b)); } }
    else if (familia === "pdf") r = await pdf(arq, v); else if (familia === "texto") r = await texto(arq, tam); else if (temFicha(familia, nome)) r = await pacote(arq, v, tam, nome);
    return limpa(r);
  } catch (e) { console.error("ficha:", e.message); return {}; }
}
