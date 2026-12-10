import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import viteTsConfigPaths from "vite-tsconfig-paths";

const FRAMEWORK = new Set([
	"react",
	"react-dom",
	"scheduler",
	"axios",
	"i18next",
	"react-i18next",
]);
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
		rollupOptions: {
			output: {
				// merge tiny lazy chunks (many 0.3-1 KB gzip files): saves ~3 KB gzip total, initial JS unchanged
				experimentalMinChunkSize: 10_000,
				manualChunks: (id) => {
					if (!id.includes("node_modules")) return;
					const pkg = id.split("node_modules/").pop()?.split("/");
					const name = pkg?.[0]?.startsWith("@")
						? `${pkg[0]}/${pkg[1]}`
						: pkg?.[0];
					if (name && FRAMEWORK.has(name)) return "vendor-framework";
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
