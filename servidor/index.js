import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { closeSync, openSync, readSync, createReadStream, createWriteStream, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { extname, join, normalize } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import yazl from "yazl";
import { Aviso, MINI, TMP, agora, anotar, emitir, ler, gravar, novoId, ouvir, roda, todos, um } from "./banco.js";
import * as arq from "./arquivos.js"; import * as dep from "./deposito.js"; import * as tg from "./telegram.js"; import * as p from "./portas.js"; import * as lk from "./links.js"; import * as copia from "./copia.js"; import * as mais from "./mais.js";

const PORTA = Number(process.env.PORTA || 4300), WEB = process.env.WEB || "./web/out", APP = process.env.APP_URL || `http://localhost:${PORTA}`, VERSAO = "2.2.0";
const ipDe = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",").pop().trim();
const CASA = "https://sistemas.estevamsouza.com.br"; // só nas páginas públicas: chat, botão de topo e contagem de visitas
const csp = (scripts, publica) => `default-src 'self'; script-src 'self'${scripts}${publica ? " " + CASA : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:${publica ? " " + CASA : ""}; media-src 'self' blob:; font-src 'self'; connect-src 'self'${publica ? " " + CASA : ""}; frame-src 'self' blob:${publica ? " " + CASA : ""}; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'`;
const PADRAO = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "SAMEORIGIN", "permissions-policy": "camera=(), microphone=(), geolocation=()", ...(APP.startsWith("https") ? { "strict-transport-security": "max-age=31536000" } : {}) };
const json = (res, o, codigo = 200, mais = {}) => { const b = Buffer.from(JSON.stringify(o)); res.writeHead(codigo, { ...PADRAO, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "content-length": b.length, ...mais }).end(b); };
async function corpo(req, max = 1e6) { const l = []; let n = 0; for await (const x of req) { n += x.length; if (n > max) throw new Aviso("Pedido grande demais.", 413); l.push(x); } if (!n) return {}; try { const o = JSON.parse(Buffer.concat(l)); if (o && typeof o === "object") return o; } catch { /* abaixo */ } throw new Aviso("Pedido inválido."); }
const ids = (d) => { if (!Array.isArray(d.ids) || !d.ids.length || d.ids.length > 5000) throw new Aviso("Escolha ao menos um item."); return d.ids.map(String); };

/* ---- entrega de conteúdo, com leitura do meio (vídeo, áudio, retomada) ---- */
const NA_TELA = /^(image\/(png|jpeg|gif|webp|avif|bmp)|video\/|audio\/|application\/pdf$)/;
const disposicao = (tipo, nome) => `${tipo}; filename="${nome.normalize("NFD").replace(/[^\x20-\x7e]|["\\]/g, "")}"; filename*=UTF-8''${encodeURIComponent(nome).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16))}`;
async function entregar(req, res, n, versao, baixar) {
  const v = um("select * from versoes where id=? and no=?", versao || n.versao, n.id); if (!v) throw new Aviso("Este arquivo não tem conteúdo.", 404);
  const tam = v.tamanho, marca = `"${v.id}"`, mime = n.mime, abre = !baixar && NA_TELA.test(mime), texto = !baixar && !abre && ["texto", "imagem"].includes(n.familia);
  const h = { ...PADRAO, "accept-ranges": "bytes", etag: marca, "cache-control": "private, no-cache", "content-type": abre ? mime : texto ? "text/plain; charset=utf-8" : "application/octet-stream", "content-disposition": disposicao(abre || texto ? "inline" : "attachment", n.nome), "content-security-policy": mime === "application/pdf" ? "default-src 'none'; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'self'" : "sandbox; default-src 'none'; media-src 'self'; img-src 'self'; style-src 'unsafe-inline'" };
  if (req.headers["if-none-match"] === marca && !req.headers.range) return res.writeHead(304, h).end();
  let ini = 0, fim = tam - 1, codigo = 200; const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  if (r && (r[1] || r[2]) && (!req.headers["if-range"] || req.headers["if-range"] === marca)) { if (r[1]) { ini = Number(r[1]); if (r[2]) fim = Math.min(fim, Number(r[2])); } else ini = Math.max(0, tam - Number(r[2])); if (ini > fim || ini >= tam) return res.writeHead(416, { ...h, "content-range": `bytes */${tam}` }).end(); codigo = 206; h["content-range"] = `bytes ${ini}-${fim}/${tam}`; }
  h["content-length"] = tam ? fim - ini + 1 : 0; if (req.method === "HEAD" || !tam) return res.writeHead(codigo, h).end();
  const f = dep.conteudo(v.id, ini, fim); let primeiro; try { primeiro = await f.next(); } catch (e) { throw new Aviso("Não consegui trazer este arquivo do Telegram: " + e.message, 502); }
  res.writeHead(codigo, h); await pipeline(Readable.from((async function* () { if (!primeiro.done) yield primeiro.value; yield* f; })(), { objectMode: false }), res).catch(() => {});
}
async function empacotar(res, nos, nome) {
  const z = new yazl.ZipFile(), usados = new Set(); let n = 0;
  const poe = (x, base) => { let c = base + x.nome.replaceAll(":", "-"); if (usados.has(c)) c = base + `${x.id}-${x.nome}`; usados.add(c); if (x.tipo === "pasta") { z.addEmptyDirectory(c, { mtime: new Date(x.mudado) }); for (const f of todos("select * from nos where pai=? and lixo is null order by nome", x.id)) poe(f, c + "/"); return; } n++; z.addReadStreamLazy(c, { mtime: new Date(x.mudado), compress: false, size: x.tamanho }, (cb) => cb(null, x.tamanho ? Readable.from(dep.conteudo(x.versao), { objectMode: false }) : Readable.from([]))); };
  for (const x of nos) poe(x, ""); if (!n && !usados.size) throw new Aviso("Não há nada para baixar."); z.on("error", () => res.destroy());
  res.writeHead(200, { ...PADRAO, "content-type": "application/zip", "content-disposition": disposicao("attachment", nome + ".zip"), "cache-control": "no-store" }); z.end(); await pipeline(z.outputStream, res).catch(() => res.destroy());
}

/* ---- rotas ---- */
const rotas = []; const rota = (m, c, f, o = {}) => rotas.push({ m, r: new RegExp("^/api" + c.replace(/:\w+/g, "([\\w-]+)") + "$"), f, ...o }); const aberta = { aberta: true }, soSessao = { sessao: true };
rota("GET", "/eu", ({ req }) => ({ dentro: !!p.quem(req), conta: p.temConta(), versao: VERSAO }), aberta);
rota("POST", "/entrar", async ({ req, res, ip }) => { const d = await corpo(req, 5000), r = p.entrar(d.senha, d.codigo, ip, req.headers["user-agent"]); if (!r.cookie) return r; void tg.avisar("acesso", `Alguém entrou no seu Baú agora. IP ${ip}. Se não foi você, troque a senha em Ajustes.`); json(res, { ok: true }, 200, { "set-cookie": r.cookie }); }, aberta);
rota("POST", "/convite", async ({ req, res, ip }) => { const d = await corpo(req, 5000), r = p.aceitarConvite(d.convite, d.senha, ip, req.headers["user-agent"]); json(res, { ok: true }, 200, { "set-cookie": r.cookie }); }, aberta);
rota("POST", "/sair", ({ res, eu }) => json(res, { ok: true }, 200, { "set-cookie": p.sair(eu.sessao) }), soSessao);

rota("GET", "/pasta/:id", ({ a, q }) => arq.listar(a[0], q)); rota("GET", "/procurar", ({ q }) => arq.procurar(q)); rota("GET", "/secao/:nome", ({ a }) => { if (a[0] === "links") return { itens: lk.todosLinks() }; if (!Object.hasOwn(arq.secao, a[0])) throw new Aviso("Seção desconhecida.", 404); return arq.secao[a[0]](); });
rota("GET", "/arvore", () => todos("select id,pai,nome,cor from nos where tipo='pasta' and lixo is null order by nome collate nocase limit 5000"));
rota("POST", "/pastas", async ({ req }) => { const d = await corpo(req); return arq.criarPasta(d.pai, d.nome); });
rota("GET", "/item/:id", ({ a }) => arq.detalhe(a[0])); rota("PATCH", "/item/:id", async ({ a, req }) => arq.mudar(a[0], await corpo(req)));
rota("POST", "/mover", async ({ req }) => { const d = await corpo(req); return arq.mover(ids(d), d.destino); }); rota("POST", "/copiar", async ({ req }) => { const d = await corpo(req); return arq.copiar(ids(d), d.destino); });
rota("POST", "/lixeira", async ({ req }) => arq.jogarFora(ids(await corpo(req)))); rota("POST", "/restaurar", async ({ req }) => arq.restaurar(ids(await corpo(req)))); rota("POST", "/apagar", async ({ req }) => arq.apagarDeVez(ids(await corpo(req)))); rota("POST", "/esvaziar", () => arq.esvaziar());
rota("POST", "/versao/:id/:v/voltar", ({ a }) => arq.voltarVersao(a[0], a[1])); rota("DELETE", "/versao/:id/:v", ({ a }) => arq.apagarVersao(a[0], a[1]));
rota("PUT", "/texto/:id", async ({ a, req }) => { const n = arq.no(a[0]); if (n.tipo !== "arquivo") throw new Aviso("Isto não é um arquivo."); const d = await corpo(req, 6e6), t = join(TMP, novoId(8)); writeFileSync(t, String(d.texto ?? "")); return arq.guardarArquivo(t, { pai: n.pai, nome: n.nome, mime: n.mime }); });
rota("POST", "/texto", async ({ req }) => { const d = await corpo(req, 6e6), t = join(TMP, novoId(8)); writeFileSync(t, String(d.texto ?? "")); return arq.guardarArquivo(t, { pai: arq.pasta(d.pai), nome: d.nome, modo: "novo" }); });

rota("POST", "/envios", async ({ req }) => { if (!tg.pronto()) throw new Aviso("Ligue o seu Telegram em Ajustes antes de enviar.", 409); return arq.abrirEnvio(await corpo(req)); });
rota("GET", "/envios/:id", ({ a }) => ({ recebido: arq.envio(a[0]).recebido })); rota("DELETE", "/envios/:id", ({ a }) => arq.cancelarEnvio(a[0])); rota("POST", "/envios/:id/fim", ({ a }) => arq.concluirEnvio(a[0]));
async function parteDe(id, em, req) {
  const solta = arq.travar(id); try { const e = arq.envio(id), de = Number(em); if (de !== e.recebido) throw new Aviso("Parte fora de ordem.", 409, { recebido: e.recebido }); let n = de; const max = Math.min(e.tamanho, de + 64e6);
    await pipeline(req, async function* (f) { for await (const x of f) { n += x.length; if (n > max) throw new Aviso("A parte é maior que o arquivo.", 413); yield x; } }, createWriteStream(arq.provisorio(id), { flags: "a" })); return { recebido: n }; } finally { solta(); } }
rota("PUT", "/envios/:id/:de", ({ a, req }) => parteDe(a[0], a[1], req));

rota("GET", "/conteudo/:id", ({ a, q, req, res }) => { if (req.method === "GET" && !/^bytes=[1-9]/.test(req.headers.range || "")) roda("update nos set visto=? where id=?", agora(), a[0]); return entregar(req, res, arq.no(a[0]), q.versao, q.baixar === "1"); });
rota("GET", "/mini/:v", ({ a, res }) => miniatura(res, a[0]));
rota("GET", "/zip", ({ q, res }) => { const l = String(q.ids || "").split(",").filter(Boolean).slice(0, 1000).map(arq.no); return empacotar(res, l, l.length === 1 ? l[0].nome : "Baú"); });
rota("GET", "/numeros", () => arq.numeros()); rota("GET", "/repetidos", () => arq.repetidos()); rota("GET", "/historico", ({ q }) => mais.historico(q)); rota("GET", "/historico/dias", () => mais.diasAtivos()); rota("GET", "/historico/planilha", ({ res }) => { const b = Buffer.from(mais.planilha()); res.writeHead(200, { ...PADRAO, "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="bau-atividade.csv"', "content-length": b.length, "cache-control": "no-store" }).end(b); });
rota("GET", "/painel", () => mais.painel()); rota("GET", "/dia/:d", ({ a }) => mais.noDia(a[0])); rota("GET", "/mapa/:id", ({ a }) => mais.mapa(a[0])); rota("GET", "/dentro/:id", ({ a }) => mais.dentroDoZip(a[0]));
rota("GET", "/etiquetas", () => mais.etiquetas()); rota("POST", "/etiquetas", async ({ req }) => { const d = await corpo(req); if (!d.de) throw new Aviso("Diga qual etiqueta."); return mais.trocarEtiqueta(d.de, d.para); }); rota("POST", "/etiquetar", async ({ req }) => { const d = await corpo(req); return mais.etiquetar(ids(d), d.por, d.tira); });
rota("GET", "/colecoes", () => mais.colecoes()); rota("POST", "/colecoes", async ({ req }) => mais.criarColecao(await corpo(req))); rota("DELETE", "/colecoes/:id", ({ a }) => mais.apagarColecao(a[0]));
rota("GET", "/limpeza", () => mais.limpeza()); rota("POST", "/limpeza/versoes", async ({ req }) => mais.limparVersoes((await corpo(req)).manter)); rota("POST", "/limpeza/repetidos", () => mais.limparRepetidos());
rota("GET", "/conferir", () => mais.conferencia()); rota("POST", "/conferir", async ({ req }) => mais.conferirTudo((await corpo(req)).so)); rota("POST", "/conferir/parar", () => mais.pararConferencia()); rota("POST", "/conferir/:id", ({ a }) => mais.conferirItem(a[0]));
rota("GET", "/trazer", () => mais.trazendo()); rota("POST", "/trazer", async ({ req }) => mais.trazer(await corpo(req, 9000)), soSessao); rota("DELETE", "/trazer/:id", ({ a }) => mais.pararVinda(a[0]));
rota("GET", "/pedidos", () => mais.pedidos()); rota("POST", "/pedidos", async ({ req }) => mais.criarPedido(await corpo(req, 9000)), soSessao); rota("DELETE", "/pedidos/:id", ({ a }) => mais.apagarPedido(a[0]), soSessao); rota("POST", "/telegram/mandar/:id", ({ a }) => mais.mandarAoDono(a[0]));
const doPedido = (a, req) => { const p = mais.abrirPedido(a[0]); if (!lk.liberado(p, req)) throw new Aviso("Este pedido pede senha.", 401); return p; };
rota("GET", "/r/:p", ({ a, req }) => { const p = mais.abrirPedido(a[0]); return lk.liberado(p, req) ? mais.pedidoPublico(p) : { pedeSenha: true }; }, aberta); rota("POST", "/r/:p", async ({ a, req, res, ip }) => { const p = mais.abrirPedido(a[0]); json(res, { ok: true }, 200, { "set-cookie": lk.destravar(p, (await corpo(req, 5000)).senha, ip) }); }, aberta);
rota("POST", "/r/:p/envios", async ({ a, req }) => mais.envioPedido(doPedido(a, req), await corpo(req, 9000)), aberta); rota("GET", "/r/:p/envios/:e", ({ a, req }) => { mais.doPedido(doPedido(a, req), a[1]); return { recebido: arq.envio(a[1]).recebido }; }, aberta); rota("DELETE", "/r/:p/envios/:e", ({ a, req }) => { mais.doPedido(doPedido(a, req), a[1]); return arq.cancelarEnvio(a[1]); }, aberta); rota("PUT", "/r/:p/envios/:e/:de", ({ a, req }) => { mais.doPedido(doPedido(a, req), a[1]); return parteDe(a[1], a[2], req); }, aberta); rota("POST", "/r/:p/envios/:e/fim", ({ a, req }) => mais.fimPedido(doPedido(a, req), a[1]), aberta);
rota("GET", "/categorias", () => arq.categorias()); rota("POST", "/organizar", async ({ req }) => { const d = await corpo(req); return arq.organizar(d.pasta, d.por, d.ver === true); }); rota("GET", "/fichas", () => arq.lendoFichas()); rota("POST", "/fichas", async ({ req }) => arq.relerFichas((await corpo(req)).tudo === true));
rota("GET", "/fila", () => dep.fila()); rota("POST", "/fila/tentar", () => (dep.tentarDeNovo(), { ok: true })); rota("POST", "/cache/limpar", () => ({ solto: dep.limparCache() }));

rota("GET", "/links/:no", ({ a }) => lk.doNo(a[0])); rota("POST", "/links/:no", async ({ a, req }) => lk.criar(a[0], await corpo(req))); rota("DELETE", "/links/:id", ({ a }) => lk.apagar(a[0]));
rota("GET", "/telegram", () => ({ ...tg.situacao(), copias: copia.ultimas() })); rota("POST", "/telegram/bot", async ({ req }) => tg.ligarBot((await corpo(req, 5000)).token), soSessao); rota("POST", "/telegram/canal", async ({ req }) => tg.usarCanal((await corpo(req, 5000)).id), soSessao); rota("POST", "/telegram/copia", async () => { if (!tg.pronto()) throw new Aviso("Ligue o Telegram primeiro."); return copia.copiar(); }, soSessao); rota("POST", "/telegram/desligar", async () => { await tg.desligar(); return tg.situacao(); }, soSessao); rota("POST", "/telegram/dono", () => { gravar("dono", null); gravar("codigo", novoId(6)); return tg.situacao(); }, soSessao);
rota("GET", "/ajustes", ({ eu }) => ({ fator: p.fator(), sessoes: p.sessoes(eu.sessao), chaves: p.chaves(), lixeiraDias: ler("lixeiraDias", 30), avisos: ler("avisos", { falha: true, acesso: true }) }), soSessao); rota("PATCH", "/ajustes", async ({ req }) => { const d = await corpo(req), n = Number(d.lixeiraDias); if (d.lixeiraDias !== undefined && [0, 7, 30, 90].includes(n)) gravar("lixeiraDias", n); if (d.avisos && typeof d.avisos === "object") gravar("avisos", Object.fromEntries(["falha", "acesso", "pedido", "link", "semanal"].map((k) => [k, d.avisos[k] === true]))); return { lixeiraDias: ler("lixeiraDias", 30), avisos: ler("avisos", { falha: true, acesso: true }) }; }, soSessao);
rota("POST", "/ajustes/senha", async ({ req, eu, ip }) => { const d = await corpo(req, 5000); return p.trocarSenha(d.atual, d.nova, eu.sessao, ip); }, soSessao); rota("POST", "/ajustes/fator", () => p.comecarFator(), soSessao); rota("PUT", "/ajustes/fator", async ({ req }) => p.ligarFator((await corpo(req, 5000)).codigo), soSessao); rota("POST", "/ajustes/fator/desligar", async ({ req, ip }) => p.desligarFator((await corpo(req, 5000)).senha, ip), soSessao);
rota("DELETE", "/ajustes/sessoes/:id", ({ a, eu }) => p.encerrar(a[0], eu.sessao), soSessao); rota("POST", "/ajustes/chaves", async ({ req }) => p.novaChave((await corpo(req, 5000)).nome), soSessao); rota("DELETE", "/ajustes/chaves/:id", ({ a }) => p.apagarChave(a[0]), soSessao);
rota("GET", "/avisos", ({ req, res }) => { res.writeHead(200, { ...PADRAO, "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" }); res.write("retry: 4000\n\n"); const solta = ouvir((t, d) => res.write(`event: ${t}\ndata: ${JSON.stringify(d)}\n\n`)), bate = setInterval(() => res.write(": vivo\n\n"), 25_000); req.on("close", () => { solta(); clearInterval(bate); }); });
// link público
rota("GET", "/p/:l", ({ a, q, req }) => { const l = lk.abrir(a[0]); return lk.liberado(l, req) ? lk.conteudoPublico(l, q.item) : { pedeSenha: true }; }, aberta); rota("POST", "/p/:l", async ({ a, req, res, ip }) => { const l = lk.abrir(a[0]); json(res, { ok: true }, 200, { "set-cookie": lk.destravar(l, (await corpo(req, 5000)).senha, ip) }); }, aberta);
const doLink = (a, req) => { const l = lk.abrir(a[0]); if (!lk.liberado(l, req)) throw new Aviso("Este link pede senha.", 401); return l; };
rota("GET", "/p/:l/conteudo/:id", ({ a, q, req, res, ip }) => { const l = doLink(a, req), n = lk.alcance(l, a[1]); if (l.maximo && q.baixar !== "1") throw new Aviso("Este link só permite baixar.", 403); if (q.baixar === "1" && req.method === "GET") { const meio = /^bytes=(?!0-)/.test(req.headers.range || ""); if (!(lk.retoma(l, ip, n.id) && meio)) { lk.contar(l); if (l.usos === 0) void tg.avisar("link", `Baixaram ${n.nome} pelo seu link.`); } } return entregar(req, res, n, null, q.baixar === "1"); }, aberta); rota("GET", "/p/:l/mini/:id", ({ a, req, res }) => miniatura(res, lk.alcance(doLink(a, req), a[1]).versao), aberta); rota("GET", "/p/:l/zip/:id", ({ a, req, res }) => { const l = doLink(a, req), n = lk.alcance(l, a[1]); lk.contar(l); return empacotar(res, [n], n.nome); }, aberta);
async function miniatura(res, v) { const f = join(MINI, String(v));
  // desenho vetorial é a própria capa: vai sem permissão de rodar nada nem de buscar nada fora
  const d = !existsSync(f) && um("select v.id,v.tamanho,n.mime from versoes v join nos n on n.id=v.no where v.id=?", String(v)); if (d && d.mime === "image/svg+xml" && d.tamanho < 3e6) { const l = []; for await (const p of dep.conteudo(d.id)) l.push(p); return res.writeHead(200, { ...PADRAO, "content-type": "image/svg+xml", "content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:", "cache-control": "private, max-age=604800, immutable" }).end(Buffer.concat(l)); }
  const jpg = (x) => { const d = openSync(x, "r"), c = Buffer.alloc(2); readSync(d, c, 0, 2, 0); closeSync(d); return c[0] === 0xff; }; if (!/^[\w-]+$/.test(String(v)) || !existsSync(f)) throw new Aviso("Sem miniatura.", 404); res.writeHead(200, { ...PADRAO, "content-type": jpg(f) ? "image/jpeg" : "image/webp", "cache-control": "private, max-age=604800, immutable", "content-length": statSync(f).size }); createReadStream(f).pipe(res); }

/* ---- site ---- */
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/plain; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon" }, prontos = new Map();
/** Endereços que são de uma tela só: o painel e os links têm o mesmo arquivo para qualquer caminho dentro deles. */
const TELA = [[/^\/drive(\/|$)/, "drive.html"], [/^\/s\/[\w-]+$/, "s.html"], [/^\/r\/[\w-]+$/, "r.html"]], FECHADA = /^\/(drive|entrar|criar-senha|[sr])(\/|$)/, arquivoDe = (c) => { const f = normalize(join(WEB, c)); return f.startsWith(normalize(WEB)) && existsSync(f) && statSync(f).isFile() ? f : null; };
function site(req, res, caminho) {
  if (caminho === "/privacidade") return res.writeHead(301, { ...PADRAO, location: "/legal/privacidade" }).end(); if (caminho.length > 1 && caminho.endsWith("/")) return res.writeHead(301, { ...PADRAO, location: caminho.replace(/^\/+/, "/").replace(/\/+$/, "") || "/" }).end();
  const tela = TELA.find(([r]) => r.test(caminho)); let codigo = 200, f = arquivoDe(tela ? tela[1] : caminho === "/" ? "index.html" : caminho) || (extname(caminho) ? null : arquivoDe(caminho + ".html")); if (!f) { codigo = 404; if (extname(caminho) || !(f = arquivoDe("404.html"))) return res.writeHead(404, { ...PADRAO, "content-type": "text/plain; charset=utf-8" }).end("Não encontrado."); }
  const e = extname(f), leve = /\.(html|js|css|svg|json|txt|mjs|xml|webmanifest)$/.test(e), aceita = String(req.headers["accept-encoding"] || ""), modo = leve ? (/br/.test(aceita) ? "br" : /gzip/.test(aceita) ? "gzip" : "") : "", k = f + modo; let p = prontos.get(k);
  if (!p) { let b = readFileSync(f); if (caminho === "/bau.mjs") b = Buffer.from(b.toString().replace("__ENDERECO__", APP)); const marcas = e === ".html" ? [...new Set([...b.toString().matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => ` 'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`))].join("") : ""; if (modo) b = modo === "br" ? brotliCompressSync(b) : gzipSync(b); p = { b, marcas }; prontos.set(k, p); }
  const fechada = FECHADA.test(caminho) || caminho === "/bau.mjs"; res.writeHead(codigo, { ...PADRAO, "content-security-policy": csp(p.marcas, !fechada), "content-type": TIPOS[e] || "application/octet-stream", ...(leve ? { vary: "accept-encoding" } : {}), ...(modo ? { "content-encoding": modo } : {}), "content-length": p.b.length, "cache-control": caminho.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : "no-cache", ...(fechada ? { "x-robots-tag": "noindex, nofollow" } : {}) }).end(req.method === "HEAD" ? undefined : p.b);
}

const servidor = createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://x"), c = decodeURIComponent(u.pathname); if (c === "/healthz") return json(res, { ok: true, versao: VERSAO });
    if (!c.startsWith("/api/")) { if (req.method !== "GET" && req.method !== "HEAD") return json(res, { erro: "Método não aceito." }, 405); return site(req, res, c); }
    const m = req.method === "HEAD" ? "GET" : req.method; let x, r; for (const y of rotas) if (y.m === m && (x = y.r.exec(c))) { r = y; break; } if (!r) return json(res, { erro: "Endereço desconhecido." }, 404);
    // pedido que muda algo só da própria página: outro site não consegue agir pela sessão aberta
    if (m !== "GET" && !req.headers.authorization) { const o = req.headers.origin; if (o ? o !== new URL(APP).origin : req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin") return json(res, { erro: "Origem não aceita." }, 403); }
    const eu = p.quem(req); if (!r.aberta && !eu) return json(res, { erro: "Entre para continuar." }, 401); if (r.sessao && !eu?.sessao) return json(res, { erro: "Só pela tela, com a sua sessão." }, 403);
    const s = await r.f({ req, res, a: x.slice(1), q: Object.fromEntries(u.searchParams), eu, ip: ipDe(req) }); if (s !== undefined && !res.headersSent) json(res, s);
  } catch (e) {
    if (e instanceof URIError) e = new Aviso("Endereço inválido."); if (!(e instanceof Aviso) && !(e instanceof tg.ErroTelegram)) { if (e.code === "ERR_STREAM_PREMATURE_CLOSE" || e.code === "ECONNRESET") return res.destroy(); console.error(req.method, req.url.split("?")[0], e); }
    if (res.headersSent) return res.destroy(); if (!req.complete) req.resume(); json(res, { erro: e instanceof Aviso || e instanceof tg.ErroTelegram ? e.message : "Algo falhou aqui. Tente de novo.", ...e.extra }, e instanceof Aviso ? e.codigo : e instanceof tg.ErroTelegram ? 502 : 500);
  }
});
servidor.requestTimeout = 0; servidor.headersTimeout = 30_000; servidor.keepAliveTimeout = 65_000;

/* ---- rotina ---- */
tg.aoReceber(async (buf, nome, mime) => { const t = join(TMP, novoId(8)); writeFileSync(t, buf); await arq.guardarArquivo(t, { pai: arq.abrirCaminho(null, ["Recebidos do Telegram"]), nome, mime, modo: "novo" }); });
function faxina() {
  for (const e of todos("select id from envios where criado<?", agora() - 3 * 864e5)) arq.cancelarEnvio(e.id);
  for (const n of readdirSync(TMP)) if (!um("select 1 x from envios where id=?", n) && agora() - statSync(join(TMP, n)).mtimeMs > 36e5) rmSync(join(TMP, n), { force: true });
  const d = ler("lixeiraDias", 30); if (d) arq.esvaziar(agora() - d * 864e5); roda("delete from eventos where quando<?", agora() - 180 * 864e5); dep.aparar();
}
let mudou = false; ouvir((t) => { if (t === "pasta" || t === "arquivo") mudou = true; });
const copiaDaVez = async () => { const u = copia.ultimas()[0]; if (!mudou || !tg.pronto() || (u && agora() - u.quando < 6 * 36e5) || dep.fila().arquivos) return; mudou = false; await copia.copiar().catch((e) => { mudou = true; console.error("cópia:", e.message); }); };
if (!process.env.SEM_ROTINA) { setInterval(faxina, 36e5).unref(); setInterval(copiaDaVez, 10 * 6e4).unref(); setInterval(() => void mais.resumoSemanal().catch(() => {}), 6e5).unref(); setTimeout(() => { mudou = true; }, 5000).unref(); setTimeout(() => { if (tg.pronto()) arq.relerFichas(); }, 20_000).unref(); } faxina();
if (ler("bot")) { tg.ouvirTelegram(); void tg.menu(); } setInterval(() => { if (ler("bot")) void tg.ouvirTelegram(); }, 3000).unref(); dep.acordar(500); emitir("inicio");
servidor.listen(PORTA, () => console.log(`Baú ${VERSAO} em ${PORTA}`)); process.on("SIGTERM", () => { servidor.close(); setTimeout(() => process.exit(0), 1500).unref(); servidor.closeIdleConnections(); }); process.on("unhandledRejection", (e) => console.error("solto:", e)); void anotar;
