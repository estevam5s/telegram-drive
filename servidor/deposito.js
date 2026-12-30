// O depósito: divide, junta os pequenos, cifra, manda ao Telegram e traz de volta sob demanda.
import { createReadStream, existsSync, readdirSync, renameSync, rmSync, statSync, statfsSync } from "node:fs";
import { open, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CACHE, DADOS, FILA, agora, emitir, gravar, ler, novoId, roda, junto, todos, um } from "./banco.js";
import { BLOCO, SELO, chaveObjeto, cifrar, decifrarBloco } from "./cifra.js";
import * as tg from "./telegram.js";

export const PARTE = 18 * 1024 * 1024;               // o bot só consegue baixar até 20 MB por arquivo
const PEQUENO = 4 * 1024 * 1024, JUNTAS = 3, CABE = Number(process.env.CACHE_GB || 12) * 1e9, ESPERA = Number(process.env.JUNTAR_MS || 4000);
export const local = (versao) => join(FILA, versao);
const noCache = (o) => join(CACHE, o);

/* ---------------- ida ---------------- */
/** Dá endereço às versões novas: as grandes viram várias partes, as pequenas dividem uma mensagem. */
function distribuir() {
  const novas = todos("select v.id,v.tamanho,v.criada from versoes v where v.estado='fila' and v.tamanho>0 and not exists(select 1 from trechos t where t.versao=v.id) order by v.criada"); if (!novas.length) return;
  const objeto = (tam) => { const id = novoId(12); roda("insert into objetos(id,tamanho,criado) values(?,?,?)", id, tam, agora()); return id; };
  const trecho = (v, n, o, ini, tam) => roda("insert into trechos values(?,?,?,?,?)", v, n, o, ini, tam);
  junto(() => {
    const miudas = [];
    for (const v of novas) { if (v.tamanho < PEQUENO) { miudas.push(v); continue; } for (let n = 0, p = 0; p < v.tamanho; n++, p += PARTE) { const t = Math.min(PARTE, v.tamanho - p); trecho(v.id, n, objeto(t), 0, t); } }
    let grupo = [], soma = 0; const fecha = () => { const o = objeto(soma); let p = 0; for (const v of grupo) { trecho(v.id, 0, o, p, v.tamanho); p += v.tamanho; } grupo = []; soma = 0; };
    for (const v of miudas) { if (soma + v.tamanho > PARTE) fecha(); grupo.push(v); soma += v.tamanho; }
    // o último grupo espera um pouco: numa pasta de projeto chegam centenas de arquivos pequenos em sequência
    if (grupo.length && agora() - grupo.at(-1).criada >= ESPERA) fecha();
  });
}
async function montar(o) {
  const s = Buffer.allocUnsafe(o.tamanho); s.fill(0);
  for (const t of todos("select versao,n,ini,tam from trechos where objeto=?", o.id)) {
    if (!existsSync(local(t.versao))) throw new Error("O arquivo de origem não está mais na fila."); const f = await open(local(t.versao)); let p = 0;
    try { while (p < t.tam) { const { bytesRead } = await f.read(s, t.ini + p, t.tam - p, t.n * PARTE + p); if (!bytesRead) throw new Error("O arquivo de origem está incompleto."); p += bytesRead; } } finally { await f.close(); }
  }
  return s;
}
const saindo = new Set(); let chamado = null;
export const acordar = (ms = 0) => { clearTimeout(chamado); chamado = setTimeout(girar, ms); chamado.unref?.(); };
async function mandarObjeto(o) {
  saindo.add(o.id);
  try {
    const buf = cifrar(o.id, await montar(o)), r = await tg.mandar(buf, `${o.id}.bau`);
    if (!um("select 1 x from objetos where id=?", o.id)) { await tg.apagarMensagens([r.msg]).catch(() => {}); return; }     // apagado enquanto subia
    await writeFile(noCache(o.id), buf).catch(() => {});
    roda("update objetos set msg=?,arquivo=?,estado=case estado when 'apagar' then 'apagar' else 'pronto' end,erro=null,usado=? where id=?", r.msg, r.arquivo, agora(), o.id); if (!ler("temArquivos")) gravar("temArquivos", true);
    for (const v of todos("select distinct versao id from trechos where objeto=?", o.id)) concluir(v.id);
  } catch (e) {
    const n = o.tentativas + 1, espera = e.espera ? e.espera * 1000 : Math.min(2000 * 2 ** n, 300_000);
    roda("update objetos set tentativas=?,proxima=?,erro=? where id=?", e.espera ? o.tentativas : n, agora() + espera, String(e.message).slice(0, 300), o.id); emitir("fila", { erro: e.message });
  } finally { saindo.delete(o.id); acordar(); }
}
function concluir(v) {
  if (um("select 1 x from trechos t join objetos o on o.id=t.objeto where t.versao=? and o.estado<>'pronto'", v)) return;
  roda("update versoes set estado='pronto',local=0 where id=?", v); rmSync(local(v), { force: true }); const n = um("select no from versoes where id=?", v); emitir("arquivo", { id: n?.no, estado: "pronto" });
}
let varrendo = false;
export async function girar() {
  if (varrendo) return; varrendo = true;
  try {
    if (!tg.pronto()) return;
    distribuir();
    for (const o of todos("select * from objetos where estado='fila' and proxima<=? order by criado limit 12", agora())) { if (saindo.size >= JUNTAS) break; if (!saindo.has(o.id)) void mandarObjeto(o); }
    const fora = todos("select id,msg from objetos where estado='apagar' limit 100");
    if (fora.length) {
      const com = fora.filter((o) => o.msg && !saindo.has(o.id));
      if (com.length && tg.canal().apaga) await tg.apagarMensagens(com.map((o) => o.msg)).catch((e) => { if (e.codigo !== 400) throw e; });
      for (const o of fora) if (!saindo.has(o.id)) { roda("delete from objetos where id=? and estado='apagar'", o.id); rmSync(noCache(o.id), { force: true }); }
    }
  } catch (e) { console.error("depósito:", e.message); }
  finally { varrendo = false; const falta = um("select (select count(*) from objetos where estado in('fila','apagar'))+(select count(*) from versoes where estado='fila') n").n; if (falta) { clearTimeout(chamado); chamado = setTimeout(girar, 1000); chamado.unref?.(); } }
}
export const tentarDeNovo = () => { roda("update objetos set proxima=0,tentativas=0,erro=null where estado='fila'"); acordar(); };
export const fila = () => { const r = um("select count(*) n,coalesce(sum(tamanho),0) bytes from versoes where estado='fila'"), e = um("select erro,proxima from objetos where estado='fila' and erro is not null order by proxima desc limit 1"); return { arquivos: r.n, bytes: r.bytes, erro: e?.erro || null, subindo: saindo.size }; };
/** Solta os objetos que ninguém usa mais. Um pacote só sai quando o último arquivo dele sai. */
export function soltar(objetos) { for (const o of new Set(objetos)) if (!um("select 1 x from trechos where objeto=?", o)) { const x = um("select msg from objetos where id=?", o); if (!x) continue; if (x.msg || saindo.has(o)) roda("update objetos set estado='apagar' where id=?", o); else roda("delete from objetos where id=?", o); } acordar(500); }

/* ---------------- volta ---------------- */
const vindo = new Map();
async function objetoCifrado(id) {
  const c = noCache(id); if (existsSync(c)) { roda("update objetos set usado=? where id=?", agora(), id); return c; }
  if (!vindo.has(id)) vindo.set(id, (async () => {
    const o = um("select arquivo,tamanho from objetos where id=?", id); if (!o?.arquivo) throw new Error("Esta parte ainda não chegou ao Telegram.");
    let erro; for (let i = 0; i < 4; i++) { try { const b = await tg.trazer(o.arquivo), t = `${c}.${novoId(4)}`; await writeFile(t, b); await rename(t, c); roda("update objetos set usado=? where id=?", agora(), id); aparar(); return c; } catch (e) { erro = e; await new Promise((r) => setTimeout(r, (e.espera || 0.4 * 2 ** i) * 1000)); } } throw erro;
  })().finally(() => vindo.delete(id)));
  return vindo.get(id);
}
let aparou = 0;
export function aparar() {
  if (agora() - aparou < 15_000) return; aparou = agora(); let soma = 0; const l = [];
  for (const n of readdirSync(CACHE)) { try { const s = statSync(join(CACHE, n)); soma += s.size; l.push({ n, t: s.size, u: um("select usado from objetos where id=?", n)?.usado ?? 0 }); } catch { /* saiu no meio */ } }
  if (soma <= CABE) return; l.sort((a, b) => a.u - b.u); for (const x of l) { if (soma <= CABE * 0.85) break; rmSync(join(CACHE, x.n), { force: true }); soma -= x.t; }
}
/** Lê um intervalo [ini, fim] do conteúdo de uma versão, venha ele do disco (ainda na fila) ou do Telegram. */
export async function* conteudo(versao, ini = 0, fim = Infinity) {
  const v = um("select id,tamanho,local from versoes where id=?", versao); if (!v) throw new Error("Versão não encontrada."); fim = Math.min(fim, v.tamanho - 1); if (fim < ini) return;
  if (v.local && existsSync(local(versao))) { for await (const p of createReadStream(local(versao), { start: ini, end: fim })) yield p; return; }
  const trechos = todos("select n,objeto,ini,tam from trechos where versao=? order by n", versao); let base = 0;
  for (let i = 0; i < trechos.length; i++) {
    const t = trechos[i], de = Math.max(ini, base), ate = Math.min(fim, base + t.tam - 1);
    if (de <= ate) {
      const prox = trechos[i + 1]; const espera = objetoCifrado(t.objeto); if (prox && fim > ate) objetoCifrado(prox.objeto).catch(() => {});        // adianta a próxima parte
      const f = await open(await espera), k = chaveObjeto(t.objeto), total = um("select tamanho from objetos where id=?", t.objeto).tamanho, ultimo = Math.ceil(total / BLOCO) - 1;
      try { const p0 = t.ini + de - base, p1 = t.ini + ate - base; for (let b = Math.floor(p0 / BLOCO); b <= Math.floor(p1 / BLOCO); b++) { const tam = Math.min(BLOCO, total - b * BLOCO) + SELO, c = Buffer.allocUnsafe(tam); const { bytesRead } = await f.read(c, 0, tam, b * (BLOCO + SELO)); if (bytesRead !== tam) throw new Error("A parte guardada está incompleta."); const claro = decifrarBloco(k, b, c, b === ultimo); yield claro.subarray(Math.max(0, p0 - b * BLOCO), Math.min(claro.length, p1 - b * BLOCO + 1)); } }
      catch (e) { rmSync(noCache(t.objeto), { force: true }); throw e; } finally { await f.close(); }
    }
    base += t.tam; if (base > fim) return;
  }
}
export const espaco = () => { const s = statfsSync(DADOS); return { livre: s.bavail * s.bsize, total: s.blocks * s.bsize }; };
export function limparCache() { let n = 0; for (const x of readdirSync(CACHE)) { n += statSync(join(CACHE, x)).size; rmSync(join(CACHE, x), { force: true }); } return n; }
export { readFile, renameSync };
