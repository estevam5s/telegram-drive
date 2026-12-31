"use client";
import dynamic from "next/dynamic"; import { Recados } from "@/src/pecas";
const e = () => <div className="abrindo" />, T = { entrar: dynamic(() => import("@/src/entrar"), { ssr: false, loading: e }), drive: dynamic(() => import("@/src/drive"), { ssr: false, loading: e }), publico: dynamic(() => import("@/src/publico"), { ssr: false, loading: e }), receber: dynamic(() => import("@/src/receber"), { ssr: false, loading: e }) }, R = dynamic(async () => Recados, { ssr: false });
export function Tela({ q }: { q: keyof typeof T }) { const C = T[q]; return <><C /><R /></>; }
