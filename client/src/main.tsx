import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "@fontsource/mountains-of-christmas/700.css";
import "@fontsource/emilys-candy/400.css";
import "@fontsource-variable/nunito/index.css";
import "./i18n";
import "./index.css";

const root = document.getElementById("root");
if (root)
	createRoot(root).render(
		<StrictMode>
			<App />
		</StrictMode>,
	);
