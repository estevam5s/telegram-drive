// Gera um convite de uso único para criar (ou trocar) a senha. Rodar dentro do contêiner.
import { novoConvite } from "./portas.js";
console.log(`${process.env.APP_URL || "http://localhost:4300"}/criar-senha#${novoConvite()}`);
