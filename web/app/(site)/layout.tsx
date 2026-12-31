import type { ReactNode } from "react"; import Abertura from "@/site/abertura"; import { Chat, Pe, Topo } from "@/site/casca"; import "@/site/site.css";
export default function SiteLayout({ children }: { children: ReactNode }) { return <div className="s"><Abertura /><a href="#conteudo" className="pula">Pular para o conteúdo</a><Topo /><main id="conteudo">{children}</main><Pe /><Chat /></div>; }
