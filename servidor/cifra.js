// Tudo sai daqui cifrado (AES-256-GCM). O Telegram só guarda blocos sem nome e sem sentido.
// Cada objeto tem a própria chave, derivada da chave mestra; os blocos de 64 KB permitem ler do meio sem abrir o resto.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const mestra = Buffer.from(process.env.CIFRA || "", "hex");
if (mestra.length !== 32) { console.error("Falta a variável CIFRA (64 caracteres hexadecimais)."); process.exit(1); }
export const BLOCO = 65536, SELO = 16;
const chaveDe = (uso) => Buffer.from(hkdfSync("sha256", mestra, "bau", uso, 32));
const nonce = (n) => { const b = Buffer.alloc(12); b.writeUInt32BE(n, 8); return b; };

export const cifrado = (t) => t + Math.ceil(t / BLOCO) * SELO;
export function cifrar(objeto, claro) {
  const k = chaveDe(`objeto:${objeto}`), blocos = Math.ceil(claro.length / BLOCO), s = Buffer.allocUnsafe(cifrado(claro.length)); let p = 0;
  for (let i = 0; i < blocos; i++) { const c = createCipheriv("aes-256-gcm", k, nonce(i)); c.setAAD(Buffer.from([i === blocos - 1 ? 1 : 0])); p += c.update(claro.subarray(i * BLOCO, (i + 1) * BLOCO)).copy(s, p); c.final(); p += c.getAuthTag().copy(s, p); }
  return s;
}
/** Abre um bloco. `ultimo` entra na conferência: arquivo cortado no fim não passa por inteiro. */
export function decifrarBloco(k, i, bloco, ultimo) {
  const d = createDecipheriv("aes-256-gcm", k, nonce(i)); d.setAAD(Buffer.from([ultimo ? 1 : 0])); d.setAuthTag(bloco.subarray(bloco.length - SELO));
  return Buffer.concat([d.update(bloco.subarray(0, bloco.length - SELO)), d.final()]);
}
export const chaveObjeto = (id) => chaveDe(`objeto:${id}`);
export function decifrarTudo(objeto, buf) { const k = chaveObjeto(objeto), n = Math.ceil(buf.length / (BLOCO + SELO)), s = []; for (let i = 0; i < n; i++) s.push(decifrarBloco(k, i, buf.subarray(i * (BLOCO + SELO), (i + 1) * (BLOCO + SELO)), i === n - 1)); return Buffer.concat(s); }

export function guardar(texto) { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", chaveDe("config"), iv), b = Buffer.concat([c.update(texto, "utf8"), c.final()]); return Buffer.concat([iv, c.getAuthTag(), b]).toString("base64"); }
export function abrir(t) { const b = Buffer.from(t, "base64"), d = createDecipheriv("aes-256-gcm", chaveDe("config"), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"); }

export const resumo = (t) => createHash("sha256").update(t).digest("base64url");
const PARAM = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
export function novaSenha(s) { const sal = randomBytes(16); return `${sal.toString("hex")}:${scryptSync(s.normalize("NFKC"), sal, 64, PARAM).toString("hex")}`; }
export function confere(s, guardada) { const [sal, h] = String(guardada || "00:00").split(":"); const a = scryptSync(String(s || "").slice(0, 300).normalize("NFKC"), Buffer.from(sal, "hex"), 64, PARAM), b = Buffer.from(h, "hex"); return a.length === b.length && timingSafeEqual(a, b); }
