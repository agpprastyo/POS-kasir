import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import type { GetManualChunk } from "rollup";
import { defineConfig } from "vite";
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

const CHARTS =
	/\/DashboardCharts\.tsx$|\/node_modules\/(recharts|d3-[a-z-]+|victory-vendor|es-toolkit|decimal\.js-light|redux|redux-thunk|react-is|react-redux|@reduxjs\/toolkit|reselect|eventemitter3|immer|internmap)\//;
const config = defineConfig({
	base: "/",
	plugins: [
		viteTsConfigPaths({
			projects: ["./tsconfig.json"],
		}),
		TanStackRouterVite({ autoCodeSplitting: true }),
		tailwindcss(),
		viteReact(),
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
			"/swagger": "http://localhost:8787",
			"/healthz": "http://localhost:8787",
		},
	},
});

export default config;
