/** Tiny pushState router: no dependency, just `location.pathname`. */
import { useEffect, useState } from "react";

/** Client routes. `/join/<CODE>` pre-fills the code (QR target). `/privacy`: the Privacy page. `/preview*` is the dev-only design preview, `/doodle` the dev-only Doodle set page. */
export type Route =
	| { name: "landing" }
	| { name: "screen" }
	| { name: "join"; code: string }
	| { name: "privacy" }
	| { name: "preview" }
	| { name: "preview-frame" }
	| { name: "doodle" };

/** Parse a pathname into a Route. Unknown paths fall back to landing. */
export function parseRoute(pathname: string): Route {
	if (pathname === "/screen") return { name: "screen" };
	if (pathname === "/privacy") return { name: "privacy" };
	if (pathname === "/preview") return { name: "preview" };
	if (pathname === "/preview/frame") return { name: "preview-frame" };
	if (pathname === "/doodle") return { name: "doodle" };
	const m = pathname.match(/^\/join(?:\/([A-Za-z]{0,4}))?\/?$/);
	if (m) return { name: "join", code: (m[1] ?? "").toUpperCase() };
	return { name: "landing" };
}

/** Navigate without reload. */
export function navigate(path: string): void {
	history.pushState(null, "", path);
	window.dispatchEvent(new PopStateEvent("popstate"));
}

/** Current route; re-renders on navigation and back/forward. */
export function useRoute(): Route {
	const [route, setRoute] = useState(() => parseRoute(location.pathname));
	useEffect(() => {
		const onPop = () => setRoute(parseRoute(location.pathname));
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	}, []);
	return route;
}
