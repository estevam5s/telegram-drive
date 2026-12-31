import type { ReactNode } from "react"; import "@/src/estilo.css"; import "@/src/bento.css"; import "@/src/moldura.css";
export default function AppLayout({ children }: { children: ReactNode }) { return <><script src="/tema.js" />{children}</>; }
