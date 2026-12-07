import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import viteTsConfigPaths from "vite-tsconfig-paths";

const config = defineConfig({
	base: "/",
	plugins: [
		viteTsConfigPaths({
			projects: ["./tsconfig.json"],
		}),
		TanStackRouterVite(),
		tailwindcss(),
		viteReact(),
	],
	build: {
		rollupOptions: {
			output: {
				manualChunks: (id) => {
					if (id.includes("node_modules")) {
						if (
							id.includes("react") ||
							id.includes("react-dom") ||
							id.includes("axios") ||
							id.includes("i18next")
						) {
							return "vendor-framework";
						}
						if (id.includes("@tanstack")) {
							return "vendor-tanstack";
						}
						if (id.includes("@radix-ui") || id.includes("lucide-react")) {
							return "vendor-ui";
						}
						if (id.includes("recharts") || id.includes("victory")) {
							return "vendor-charts";
						}
					}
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
