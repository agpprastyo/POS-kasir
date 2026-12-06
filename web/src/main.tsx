import { RouterProvider } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";
import { createRouter } from "./router";

import "./styles.css";

const router = createRouter();

ReactDOM.createRoot(document.getElementById("root")!).render(
	<RouterProvider router={router} />,
);
