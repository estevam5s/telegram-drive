export type Item = { id: string; pai: string | null; tipo: "pasta" | "arquivo"; nome: string; cor?: string | null; favorito?: boolean; etiquetas?: string[]; criado: number; mudado: number; lixo?: number | null; tamanho?: number; mime?: string; familia?: string; versao?: string; estado?: "fila" | "pronto"; mini?: boolean; itens?: number; onde?: string };
export type Link = { id: string; no: string; senha: boolean; expira: number | null; maximo: number | null; usos: number; criado: number; vencido: boolean; nome?: string; tipo?: string; familia?: string; tamanho?: number };
export type Detalhe = Item & { descricao: string; caminho: Passo[]; links: number; versoes?: { id: string; tamanho: number; criada: number; estado: string; sha: string; atual: boolean; partes: number }[]; total?: { arquivos: number; bytes: number } };
export type Passo = { id: string; nome: string };
export class Falha extends Error { constructor(m: string, public codigo: number, public dado: Record<string, unknown> = {}) { super(m); } }
export async function api<T = any>(metodo: string, caminho: string, dado?: unknown): Promise<T> {
  let r: Response; try { r = await fetch("/api" + caminho, { method: metodo, headers: dado === undefined ? undefined : { "content-type": "application/json" }, body: dado === undefined ? undefined : JSON.stringify(dado) }); } catch { throw new Falha("Sem conexão com o Baú.", 0); }
  const o = await r.json().catch(() => ({})); if (r.ok) return o;
  if (r.status === 401 && location.pathname.startsWith("/drive")) location.assign("/entrar?volta=" + encodeURIComponent(location.pathname));
  throw new Falha(o.erro || "Algo falhou. Tente de novo.", r.status, o);
}
export const tam = (n = 0) => { if (n < 1000) return `${n} B`; const u = ["kB", "MB", "GB", "TB"]; let i = -1; do { n /= 1000; i++; } while (n >= 999.5 && i < 3); return `${n.toLocaleString("pt-BR", { maximumFractionDigits: n < 10 ? 1 : 0 })} ${u[i]}`; };
export const conta = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
export const quando = (t?: number | null) => { if (!t) return ""; const d = new Date(t), h = new Date(), dif = (h.getTime() - t) / 1000; if (dif < 60) return "agora"; if (dif < 3600) return `há ${Math.floor(dif / 60)} min`; if (d.toDateString() === h.toDateString()) return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); return d.toLocaleDateString("pt-BR", { day: "numeric", month: "short", ...(d.getFullYear() !== h.getFullYear() ? { year: "numeric" } : {}) }); };
export const inteiro = (t?: number | null) => (t ? new Date(t).toLocaleString("pt-BR", { dateStyle: "long", timeStyle: "short" }) : "");
export const baixar = (url: string) => { const a = document.createElement("a"); a.href = url; a.download = ""; document.body.append(a); a.click(); a.remove(); };
export const baixarItens = (l: Item[]) => { if (l.length === 1 && l[0].tipo === "arquivo") baixar(`/api/conteudo/${l[0].id}?baixar=1`); else baixar(`/api/zip?ids=${l.map((x) => x.id).join(",")}`); };
