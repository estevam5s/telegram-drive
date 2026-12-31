import type { ReactNode } from "react"; import { Etiqueta } from "./pecas";
export const Cabeca = ({ e, t, x, children }: { e: string; t: ReactNode; x: string; children?: ReactNode }) => <section className="s-cap"><div className="raios" aria-hidden="true" /><div className="c"><Etiqueta>{e}</Etiqueta><h1>{t}</h1><p>{x}</p>{children}</div></section>;
