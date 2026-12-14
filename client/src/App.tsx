import { type CSSProperties, lazy, Suspense } from "react";
import { Button } from "./components/ui";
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

/**
 * Landing: Join (Player, on a phone) or Create (Screen, on the projector laptop). One full-screen pine band framed by a
 * garland on the top and bottom edges, sliding in opposite directions (tilted, parallel, on wide screens); title, floating
 * art and the stacked buttons centered.
 */
export function Landing() {
	return (
		<main className="band min-h-dvh flex flex-col pb-0!">
			{/* On wide screens the two garlands run at the same tilt (parallel), still sliding opposite ways. */}
			<div className="garland garland-tilt mt-0!" aria-hidden="true" />
			<div className="flex-1 grid place-items-center px-6 py-8">
				<div className="w-full max-w-6xl grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)]">
					<div className="hidden lg:block">
						<img src="/art/laptop-tree.webp" alt="" className="float w-full h-[min(52vh,440px)] object-contain" />
					</div>
					<div className="flex flex-col items-center gap-6 text-center">
						<img src="/art/phone-landing.webp" alt="" className="lg:hidden w-full h-[min(30vh,240px)] object-contain" />
						<h1 className="title text-6xl sm:text-7xl lg:text-8xl max-w-none">
							Christmas Pictionary
							<span className="block mt-2 text-3xl sm:text-4xl lg:text-5xl text-accent">against Santa</span>
						</h1>
						<div className="flex flex-col gap-5 w-full max-w-sm">
							<Button variant="primary" size="lg" onClick={() => navigate("/join")}>
								Join
							</Button>
							<Button size="lg" onClick={() => navigate("/screen")}>
								Create
							</Button>
						</div>
						<p className="text-lg lg:text-xl text-balance text-surface/85">
							Create on the projector laptop. Join on your phone.
						</p>
					</div>
					<div className="hidden lg:block">
						<img
							src="/art/santa-judge.webp"
							alt=""
							className="float w-full h-[min(52vh,440px)] object-contain"
							style={{ "--float-delay": "-1.9s" } as CSSProperties}
						/>
					</div>
				</div>
			</div>
			<div className="garland garland-reverse garland-tilt mt-0!" aria-hidden="true" />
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
