import type { Metadata } from "next"; import { Tela } from "../tela";
export const metadata: Metadata = { title: "Criar senha", robots: { index: false, follow: false } };
export default function P() { return <Tela q="entrar" />; }
