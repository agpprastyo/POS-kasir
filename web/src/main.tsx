import { RouterProvider } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";
import { createRouter } from "./router";

import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "./styles.css";

const router = createRouter();

// Offline code (service worker registration, indicator) stays out of the initial JS.
if ("serviceWorker" in navigator) {
	addEventListener("load", () => import("./offline/mount"), { once: true });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
	<RouterProvider router={router} />,
);
