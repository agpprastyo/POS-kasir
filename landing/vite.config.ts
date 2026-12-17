import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { appVersion } from "./version.ts";

export default defineConfig({
	define: { __APP_VERSION__: JSON.stringify(appVersion()) },
	plugins: [react(), tailwindcss()],
	server: {
		fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] },
	},
});
