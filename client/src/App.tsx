import { lazy, Suspense } from "react";
import { Button, TopBand } from "./components/ui";
import { navigate, useRoute } from "./router";
import { Join } from "./views/Join";
import { Screen } from "./views/Screen";

/** Dev-only design preview; `import.meta.env.DEV` is false in the build, so these chunks are never emitted. */
const PreviewPage = import.meta.env.DEV
	? lazy(() => import("./preview/Preview").then((m) => ({ default: m.PreviewPage })))
	: null;
const PreviewFrame = import.meta.env.DEV
	? lazy(() => import("./preview/Preview").then((m) => ({ default: m.PreviewFrame })))
	: null;

/** Landing: Join (Player, on a phone) or Create (Screen, on the projector laptop). Pine band with the art up top. */
export function Landing() {
	return (
		<main className="min-h-dvh flex flex-col">
			<TopBand className="mx-auto w-full max-w-6xl px-6 pt-6 pb-4 grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)]">
				<img src="/art/laptop-tree.webp" alt="" className="hidden lg:block w-full h-[min(52vh,440px)] object-contain" />
				<div className="flex flex-col items-center gap-4 text-center">
					<img src="/art/phone-landing.webp" alt="" className="lg:hidden w-full h-[min(30vh,240px)] object-contain" />
					<h1 className="title text-6xl sm:text-7xl lg:text-8xl max-w-none">
						Christmas Pictionary
						<span className="block mt-2 text-3xl sm:text-4xl lg:text-5xl text-accent">against Santa</span>
					</h1>
				</div>
				<img src="/art/santa-judge.webp" alt="" className="hidden lg:block w-full h-[min(52vh,440px)] object-contain" />
			</TopBand>
			<div className="flex-1 grid place-items-center p-6">
				<div className="flex flex-col gap-5 w-full max-w-md lg:max-w-xl">
					<div className="flex flex-col lg:flex-row gap-5 [&>*]:flex-1">
						<Button variant="primary" size="lg" onClick={() => navigate("/join")}>
							Join
						</Button>
						<Button size="lg" onClick={() => navigate("/screen")}>
							Create
						</Button>
					</div>
					<p className="text-muted text-center">Create on the projector laptop. Join on your phone.</p>
				</div>
			</div>
		</main>
	);
}

/** Root: picks the view from the URL (`/`, `/screen`, `/join`, `/join/<CODE>`, dev: `/preview`). */
export function App() {
	const route = useRoute();
	if (route.name === "preview" && PreviewPage)
		return (
			<Suspense>
				<PreviewPage />
			</Suspense>
		);
	if (route.name === "preview-frame" && PreviewFrame)
		return (
			<Suspense>
				<PreviewFrame />
			</Suspense>
		);
	if (route.name === "screen") return <Screen />;
	if (route.name === "join") return <Join key={route.code} initialCode={route.code} />;
	return <Landing />;
}
