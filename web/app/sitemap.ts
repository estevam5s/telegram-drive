import type { MetadataRoute } from "next"; import { LEGAL } from "@/lib/legal"; import { MENU, URL_SITE } from "@/lib/site";
export const dynamic = "force-static"; export default function sitemap(): MetadataRoute.Sitemap { return ["", ...MENU.map((m) => m[0]), "/perguntas", "/novidades", ...Object.keys(LEGAL).map((k) => `/legal/${k}`)].map((p) => ({ url: URL_SITE + p })); }
