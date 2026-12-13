import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import type { GetManualChunk } from "rollup";
import { minify } from "terser";
import { defineConfig, type Plugin } from "vite";
import viteTsConfigPaths from "vite-tsconfig-paths";

const FRAMEWORK = new Set([
	"react",
	"react-dom",
	"scheduler",
	"axios",
	"i18next",
	"react-i18next",
	"use-sync-external-store",
]);
let eager: Set<string> | undefined;
let login: Set<string> | undefined;
type Api = Parameters<GetManualChunk>[1];
function reach(
	{ getModuleInfo, getModuleIds }: Api,
	root: (m: string) => boolean,
) {
	const seen = new Set<string>();
	const stack = [...getModuleIds()].filter(root);
	for (let m = stack.pop(); m; m = stack.pop()) {
		if (seen.has(m)) continue;
		seen.add(m);
		stack.push(...(getModuleInfo(m)?.importedIds ?? []));
	}
	return seen;
}
function eagerSet(api: Api) {
	eager ??= reach(api, (m) => !!api.getModuleInfo(m)?.isEntry);
	return eager;
}
function loginSet(api: Api) {
	login ??= reach(api, (m) => /\/login\.tsx\?tsr-split/.test(m));
	return login;
}

// Emits /sw.js with the precache list. Heavy lazy chunks (charts, reports) and non-woff2 fonts stay
// out of the precache; the SW caches them on first use.
function offlineShell(): Plugin {
	return {
		name: "offline-shell",
		apply: "build",
		async generateBundle(_, bundle) {
			const html = bundle["index.html"];
			const assets = Object.keys(bundle).filter(
				(f) =>
					f !== "index.html" &&
					!/^assets\/(charts|route-reports)-|\.woff$/.test(f),
			);
			const version = createHash("sha1")
				.update(assets.join())
				.update(html && "source" in html ? String(html.source) : "")
				.digest("hex")
				.slice(0, 10);
			const src = readFileSync(new URL("./sw/sw.js", import.meta.url), "utf8")
				.replace("__VERSION__", version)
				.replace(
					'["__ASSETS__"]',
					JSON.stringify(assets.map((f) => f.slice(7))),
				);
			const { code } = await minify(src, {
				compress: { passes: 3, toplevel: true },
				mangle: { toplevel: true },
			});
			this.emitFile({ type: "asset", fileName: "sw.js", source: code });
		},
	};
}

const CHARTS =
	/\/DashboardCharts\.tsx$|\/node_modules\/(recharts|d3-[a-z-]+|victory-vendor|es-toolkit|decimal\.js-light|redux|redux-thunk|react-is|react-redux|@reduxjs\/toolkit|reselect|eventemitter3|immer|internmap)\//;

// App version (#341): deploy injects VITE_APP_VERSION from the `v*` tag (or
// `dev` on staging); local builds fall back to this package's synced version.
// ponytail: no git-describe derivation — env/package.json is enough until a
// build must self-describe a checkout with neither.
const pkgVersion = (
	JSON.parse(
		readFileSync(new URL("./package.json", import.meta.url), "utf8"),
	) as { version?: string }
).version;
const appVersion = process.env.VITE_APP_VERSION || pkgVersion || "dev";

const config = defineConfig({
	base: "/",
	define: {
		"import.meta.env.VITE_APP_VERSION": JSON.stringify(appVersion),
	},
	plugins: [
		viteTsConfigPaths({
			projects: ["./tsconfig.json"],
		}),
		TanStackRouterVite({ autoCodeSplitting: true }),
		tailwindcss(),
		viteReact(),
		offlineShell(),
	],
	build: {
		minify: "terser",
		terserOptions: {
			compress: { passes: 5, pure_getters: true, toplevel: true },
			mangle: { toplevel: true },
			format: { comments: false },
		},
		rollupOptions: {
			output: {
				manualChunks: (id, api) => {
					if (id.includes("node_modules")) {
						const pkg = id.split("node_modules/").pop()?.split("/");
						const name = pkg?.[0]?.startsWith("@")
							? `${pkg[0]}/${pkg[1]}`
							: pkg?.[0];
						if (name && FRAMEWORK.has(name)) return "vendor-framework";
					}
					if (id.startsWith("\0"))
						return id.includes("commonjsHelpers")
							? "vendor-framework"
							: undefined;
					if (eagerSet(api).has(id)) return "main";
					if (id.includes("/src/offline/")) return "offline";
					if (loginSet(api).has(id)) return;
					if (CHARTS.test(id)) return "charts";
					if (/_dashboard\.reports|\/components\/reports\//.test(id))
						return "route-reports";
					return "app";
				},
			},
		},
	},
	server: {
		fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] },
		proxy: {
			"/api": { target: "http://localhost:8787", ws: true },
			"/healthz": "http://localhost:8787",
		},
	},
});

export default config;
