// Fila de envio no navegador: três arquivos por vez, em pedaços, com retomada quando a rede cai.
import { api, Falha } from "./api";
export type Envio = { id: number; nome: string; tamanho: number; feito: number; estado: "espera" | "indo" | "fim" | "erro" | "cancelado"; erro?: string; igual?: boolean };
type Interno = Envio & { arquivo: File; pai: string | null; caminho: string; base: string; envio?: string; xhr?: XMLHttpRequest };
const PEDACO = 8 * 1024 * 1024, JUNTOS = 3; let lista: Interno[] = [], seq = 0, ativos = 0; const ouvintes = new Set<() => void>(); let foto: Envio[] = [], pintando = 0;
const muda = (ja = false) => { if (ja) { cancelAnimationFrame(pintando); pintando = 0; publica(); } else if (!pintando) pintando = requestAnimationFrame(publica); }; const publica = () => { pintando = 0; foto = lista.map(({ arquivo: _, xhr: __, ...e }) => e); ouvintes.forEach((f) => f()); };
export const assina = (f: () => void) => (ouvintes.add(f), () => { ouvintes.delete(f); }); export const retrato = () => foto;
export const PULAR = ["node_modules", ".next", ".turbo", ".venv", "__pycache__", ".DS_Store", ".Trash"]; const pula = () => localStorage.getItem("bau-pular") !== "nao";
export function enviar(l: { arquivo: File; caminho: string }[], pai: string | null, base = "/envios") { const vai = l.filter((x) => !/^(\._|\.DS_Store$|Thumbs\.db$)/.test(x.arquivo.name) && !(pula() && x.caminho.split("/").some((p) => PULAR.includes(p)))); for (const x of vai) lista.push({ id: ++seq, nome: x.arquivo.name, tamanho: x.arquivo.size, feito: 0, estado: "espera", arquivo: x.arquivo, pai, caminho: x.caminho, base }); muda(true); for (let i = 0; i < JUNTOS; i++) void puxa(); return { vai: vai.length, fora: l.length - vai.length }; }
async function puxa() { if (ativos >= JUNTOS) return; const e = lista.find((x) => x.estado === "espera"); if (!e) return; ativos++; e.estado = "indo"; muda(); try { await sobe(e); } catch (er) { if ((e.estado as string) !== "cancelado") { e.estado = "erro"; e.erro = (er as Error).message; } } ativos--; muda(true); void puxa(); }
async function sobe(e: Interno) {
  let faltas = 0; const cancelado = () => (e.estado as string) === "cancelado";
  while (!cancelado()) {
    try {
      if (!e.envio) { const r = await api("POST", e.base, { nome: e.nome, tamanho: e.tamanho, mime: e.arquivo.type, mudado: e.arquivo.lastModified, pai: e.pai, caminho: e.caminho, pular: true }); if (r.pulado) { e.feito = e.tamanho; e.estado = "fim"; e.igual = true; return; } e.envio = r.envio as string; e.feito = 0; } else if (faltas) e.feito = (await api("GET", `${e.base}/${e.envio}`)).recebido;
      while (e.feito < e.tamanho && !cancelado()) { await parte(e, e.feito); faltas = 0; }
      if (cancelado()) return; const r = await api("POST", `${e.base}/${e.envio}/fim`, {}); e.igual = r.igual; e.estado = "fim"; e.feito = e.tamanho; return;
    } catch (er) { if (cancelado()) return; const c = er instanceof Falha ? er.codigo : 0; if (c === 404 && e.envio) { e.envio = undefined; } else if (c && c !== 409 && c < 500) throw er; else if (c === 409 && !e.envio) throw er; if (++faltas > 12) throw er; await new Promise((r) => setTimeout(r, Math.min(800 * 2 ** faltas, 20_000))); }
  }
}
function parte(e: Interno, de: number) { return new Promise<void>((ok, ruim) => { const x = (e.xhr = new XMLHttpRequest()), p = e.arquivo.slice(de, de + PEDACO); x.open("PUT", `/api${e.base}/${e.envio}/${de}`); x.upload.onprogress = (v) => { e.feito = de + v.loaded; muda(); }; x.onload = () => { if (x.status === 200) { e.feito = de + p.size; muda(); ok(); } else { let m = "O envio falhou."; try { m = JSON.parse(x.responseText).erro || m; } catch { /* sem corpo */ } ruim(new Falha(m, x.status)); } }; x.onerror = () => ruim(new Falha("A conexão caiu. Tentando de novo.", 0)); x.onabort = () => ruim(new Falha("Cancelado.", 0)); x.send(p); }); }
export function cancelar(id?: number) { for (const e of lista) if ((id === undefined || e.id === id) && (e.estado === "espera" || e.estado === "indo" || e.estado === "erro")) { e.estado = "cancelado"; e.xhr?.abort(); if (e.envio) void api("DELETE", `${e.base}/${e.envio}`).catch(() => {}); } muda(true); }
export function repetir(id?: number) { for (const e of lista) if (e.estado === "erro" && (id === undefined || e.id === id)) { e.estado = "espera"; e.erro = undefined; } muda(true); for (let i = 0; i < JUNTOS; i++) void puxa(); }
export const limpar = () => { lista = lista.filter((e) => e.estado === "espera" || e.estado === "indo"); muda(true); };
window.addEventListener("beforeunload", (ev) => { if (lista.some((e) => e.estado === "indo" || e.estado === "espera")) ev.preventDefault(); });
/** Lê o que foi solto na página, com as pastas por dentro. */
export async function soltos(dt: DataTransfer) {
  const s: { arquivo: File; caminho: string }[] = [], raizes = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean) as FileSystemEntry[]; if (!raizes.length) return [...dt.files].map((arquivo) => ({ arquivo, caminho: "" }));
  const anda = async (e: FileSystemEntry, c: string): Promise<void> => { if (e.isFile) { const f = await new Promise<File | null>((ok) => (e as FileSystemFileEntry).file(ok, () => ok(null))); if (f) s.push({ arquivo: f, caminho: c }); return; } if (pula() && PULAR.includes(e.name)) return; const l = (e as FileSystemDirectoryEntry).createReader(); for (;;) { const p = await new Promise<FileSystemEntry[]>((ok) => l.readEntries(ok, () => ok([]))); if (!p.length) break; for (const x of p) await anda(x, c ? `${c}/${e.name}` : e.name); } }; for (const r of raizes) await anda(r, ""); return s;
}
export const escolhidos = (l: FileList) => [...l].map((arquivo) => ({ arquivo, caminho: (arquivo.webkitRelativePath || "").split("/").slice(0, -1).join("/") }));
