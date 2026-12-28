import { RouterProvider } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";
import i18n, { loadLocale } from "./lib/i18n";
import { initStaleChunkReload } from "./lib/pwa/staleChunkReload";
import { createRouter } from "./router";

import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "./styles.css";

initStaleChunkReload();

const router = createRouter();

// Offline code (service worker registration, indicator) stays out of the initial JS.
if ("serviceWorker" in navigator) {
	addEventListener("load", () => import("./offline/mount"), { once: true });
}

loadLocale(i18n.language).then(() =>
	ReactDOM.createRoot(document.getElementById("root")!).render(
		<RouterProvider router={router} />,
	),
);
