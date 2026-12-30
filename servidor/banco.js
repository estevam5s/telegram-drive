// Catálogo em SQLite: pastas, arquivos, versões e onde cada pedaço mora no Telegram.
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export const DADOS = process.env.DADOS || "./dados";
export const FILA = join(DADOS, "fila"), CACHE = join(DADOS, "cache"), MINI = join(DADOS, "mini"), TMP = join(DADOS, "tmp");
for (const d of [DADOS, FILA, CACHE, MINI, TMP]) mkdirSync(d, { recursive: true });

export const db = new DatabaseSync(join(DADOS, "bau.db"));
db.exec(`pragma journal_mode=wal; pragma synchronous=normal; pragma foreign_keys=on; pragma busy_timeout=5000;
create table if not exists nos(
  id text primary key, pai text references nos(id) on delete cascade, tipo text not null check(tipo in('pasta','arquivo')), nome text not null,
  busca text not null, cor text, favorito integer not null default 0, etiquetas text not null default '[]', descricao text not null default '',
  criado integer not null, mudado integer not null, visto integer, lixo integer, versao text, tamanho integer not null default 0, mime text not null default '', familia text not null default '');
create index if not exists nos_pai on nos(pai,lixo); create index if not exists nos_lixo on nos(lixo); create index if not exists nos_mudado on nos(mudado);
create table if not exists versoes(
  id text primary key, no text not null references nos(id) on delete cascade, tamanho integer not null, sha text not null, mime text not null, criada integer not null,
  estado text not null default 'fila', local integer not null default 1);
create index if not exists versoes_no on versoes(no); create index if not exists versoes_sha on versoes(sha,tamanho); create index if not exists versoes_estado on versoes(estado);
create table if not exists objetos(
  id text primary key, tamanho integer not null, msg integer, arquivo text, estado text not null default 'fila', tentativas integer not null default 0, proxima integer not null default 0, erro text, criado integer not null, usado integer);
create index if not exists objetos_estado on objetos(estado,proxima);
create table if not exists trechos(versao text not null references versoes(id) on delete cascade, n integer not null, objeto text not null references objetos(id), ini integer not null, tam integer not null, primary key(versao,n));
create index if not exists trechos_objeto on trechos(objeto);
create table if not exists envios(id text primary key, pai text, nome text not null, tamanho integer not null, mime text not null, mudado integer, criado integer not null, modo text not null default 'versao');
create table if not exists links(id text primary key, no text not null references nos(id) on delete cascade, senha text, expira integer, maximo integer, usos integer not null default 0, visto integer, criado integer not null);
create table if not exists sessoes(id text primary key, criada integer not null, vista integer not null, ip text, agente text);
create table if not exists chaves(id text primary key, nome text not null, fim text not null, criada integer not null, vista integer);
create table if not exists eventos(id integer primary key, quando integer not null, acao text not null, alvo text not null default '', no text);
create table if not exists config(chave text primary key, valor text not null);`);

const prontas = new Map();
const pr = (sql) => { let s = prontas.get(sql); if (!s) { s = db.prepare(sql); prontas.set(sql, s); } return s; };
export const um = (sql, ...a) => pr(sql).get(...a), todos = (sql, ...a) => pr(sql).all(...a), roda = (sql, ...a) => pr(sql).run(...a);
let dentro = false;
export function junto(f) { if (dentro) return f(); dentro = true; db.exec("begin immediate"); try { const r = f(); db.exec("commit"); return r; } catch (e) { db.exec("rollback"); throw e; } finally { dentro = false; } }

export const agora = () => Date.now();
export const novoId = (n = 9) => randomBytes(n).toString("base64url");
export const simples = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const ler = (k, padrao = null) => { const l = um("select valor from config where chave=?", k); return l ? JSON.parse(l.valor) : padrao; };
export const gravar = (k, v) => (v == null ? roda("delete from config where chave=?", k) : roda("insert into config values(?,?) on conflict(chave) do update set valor=excluded.valor", k, JSON.stringify(v)));

export class Aviso extends Error { constructor(m, codigo = 400, extra) { super(m); this.codigo = codigo; this.extra = extra; } }

// avisos ao vivo para as telas abertas
const ouvintes = new Set();
export const ouvir = (f) => (ouvintes.add(f), () => ouvintes.delete(f));
export const emitir = (tipo, dado = {}) => { for (const f of ouvintes) f(tipo, dado); };
export function anotar(acao, alvo = "", no = null) { roda("insert into eventos(quando,acao,alvo,no) values(?,?,?,?)", agora(), acao, String(alvo).slice(0, 300), no); }
