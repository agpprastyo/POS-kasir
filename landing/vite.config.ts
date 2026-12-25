import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { dict } from "./src/i18n.ts";
import { appVersion } from "./version.ts";

const ORIGIN = "https://lokakas.id";
const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

// Workers assets serve /privacy from privacy.html and unknown paths from 404.html with status 404
// (wrangler.jsonc not_found_handling "404-page"), so each real route needs its own file.
// Per-page title, description and canonical go in the static HTML for crawlers that skip JS.
function routeFiles(): Plugin {
	let outDir = "dist";
	return {
		name: "route-files",
		apply: "build",
		configResolved: (c) => {
			outDir = join(c.root, c.build.outDir);
		},
		closeBundle() {
			const index = readFileSync(join(outDir, "index.html"), "utf8");
			const write = (file: string, html: string) => {
				mkdirSync(dirname(join(outDir, file)), { recursive: true });
				writeFileSync(join(outDir, file), html);
			};
			write("404.html", index);
			for (const lang of ["id", "en"] as const) {
				const t = dict[lang];
				const base = lang === "en" ? "en/" : "";
				const pages = [
					{
						file: lang === "en" ? "en.html" : "",
						path: lang === "en" ? "/en" : "/",
						title: t.meta.title,
						description: t.meta.description,
					},
					...(["privacy", "terms"] as const).map((p) => ({
						file: `${base}${p}.html`,
						path: `${lang === "en" ? "/en" : ""}/${p}`,
						title: `${t.legal[p].title} — LokaKas`,
						description: t.legal[p].description,
					})),
				];
				for (const p of pages) {
					if (!p.file) continue;
					write(
						p.file,
						index
							.replace(/<html lang="id"/, `<html lang="${t.htmlLang}"`)
							.replace(
								/<title>[^<]*<\/title>/,
								`<title>${attr(p.title)}</title>`,
							)
							.replace(
								/(<meta\s+name="description"\s+content=")[^"]*"/,
								`$1${attr(p.description)}"`,
							)
							.replace(
								/(<link rel="canonical" href=")[^"]*"/,
								`$1${ORIGIN}${p.path}"`,
							)
							.replace(
								/(<meta property="og:url" content=")[^"]*"/,
								`$1${ORIGIN}${p.path}"`,
							),
					);
				}
			}
		},
	};
}

export default defineConfig({
	define: { __APP_VERSION__: JSON.stringify(appVersion()) },
	plugins: [react(), tailwindcss(), routeFiles()],
	server: {
		fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] },
	},
});
