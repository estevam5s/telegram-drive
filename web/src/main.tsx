import { StrictMode, Suspense, lazy } from "react"; import { createRoot } from "react-dom/client";
import "@fontsource-variable/onest"; import "@fontsource-variable/jetbrains-mono"; import "./estilo.css";
import { usaRota } from "./rota"; import { Recados } from "./pecas";
const Site = lazy(() => import("./site")), Entrar = lazy(() => import("./entrar")), Drive = lazy(() => import("./drive")), Publico = lazy(() => import("./publico")), Privacidade = lazy(() => import("./site").then((m) => ({ default: m.Privacidade }))), Perdido = lazy(() => import("./site").then((m) => ({ default: m.Perdido })));
function App() { const c = usaRota().split("?")[0].replace(/(.)\/$/, "$1"); const T = c === "/" ? Site : c === "/entrar" || c === "/criar-senha" ? Entrar : c.startsWith("/drive") ? Drive : c.startsWith("/s/") ? Publico : c === "/privacidade" ? Privacidade : Perdido; return <Suspense fallback={<div className="abrindo" />}><T /></Suspense>; }
createRoot(document.getElementById("raiz")!).render(<StrictMode><App /><Recados /></StrictMode>);
