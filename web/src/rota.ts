import { useSyncExternalStore } from "react";
const o = new Set<() => void>(); addEventListener("popstate", () => o.forEach((f) => f()));
export const ir = (c: string, troca = false) => { if (c !== location.pathname + location.search) { history[troca ? "replaceState" : "pushState"](null, "", c); o.forEach((f) => f()); } };
export const usaRota = () => useSyncExternalStore((f) => (o.add(f), () => { o.delete(f); }), () => location.pathname + location.search);
