import SiteLayout from "./(site)/layout"; import { Botao } from "@/site/pecas";
export default function Perdido() { return <SiteLayout><section className="s-cap cheia"><p className="etiqueta">Erro 404</p><h1>Esta página não está no baú</h1><p>O endereço pode ter mudado ou vindo incompleto.</p><Botao para="/">Ir para o início</Botao></section></SiteLayout>; }
