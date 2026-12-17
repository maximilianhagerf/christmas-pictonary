import { type CSSProperties, lazy, Suspense, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./components/ui";
import { languageFor, showLanguage } from "./i18n";
import { navigate, useRoute } from "./router";
import { Join } from "./views/Join";
import { PrivacyLink, PrivacyPage } from "./views/Privacy";
import { Screen } from "./views/Screen";

/** Dev-only design preview; `import.meta.env.DEV` is false in the build, so these chunks are never emitted. */
const PreviewPage = import.meta.env.DEV
	? lazy(() => import("./preview/Preview").then((m) => ({ default: m.PreviewPage })))
	: null;
const PreviewFrame = import.meta.env.DEV
	? lazy(() => import("./preview/Preview").then((m) => ({ default: m.PreviewFrame })))
	: null;
/** Dev-only Doodle set page (`/doodle`), never emitted in the build. */
const DoodlePage = import.meta.env.DEV
	? lazy(() => import("./doodle/Doodle").then((m) => ({ default: m.DoodlePage })))
	: null;

/**
 * Landing: Join (Player, on a phone) or Create (Screen, on the projector laptop). One full-screen pine band, no
 * garland; title, floating art and the stacked buttons centered.
 */
export function Landing() {
	const { t } = useTranslation();
	return (
		<main className="band min-h-dvh flex flex-col pb-0!">
			<div className="flex-1 grid place-items-center px-6 py-8">
				<div className="w-full max-w-6xl grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)]">
					<div className="hidden lg:block">
						<img src="/art/laptop-tree.webp" alt="" className="float w-full h-[min(52vh,440px)] object-contain" />
					</div>
					<div className="flex flex-col items-center gap-6 text-center">
						<img
							src="/art/phone-landing.webp"
							alt=""
							className="float lg:hidden w-full h-[min(30vh,240px)] object-contain"
						/>
						<h1 className="title text-5xl sm:text-7xl lg:text-8xl max-w-none">
							{/* One line: the name's hyphens are not break points. */}
							<span className="whitespace-nowrap">{t("landing.title")}</span>
							<span className="block mt-2 text-2xl sm:text-4xl lg:text-5xl text-accent-2 [-webkit-text-stroke:0.14em_var(--color-paper)] [paint-order:stroke_fill]">
								{t("landing.subtitle")}
							</span>
						</h1>
						<div className="flex flex-col items-stretch gap-5 w-full max-w-sm mx-auto">
							<Button variant="primary" size="lg" onClick={() => navigate("/join")}>
								{t("landing.join")}
							</Button>
							<Button size="lg" onClick={() => navigate("/screen")}>
								{t("landing.create")}
							</Button>
						</div>
						<p className="text-lg lg:text-xl text-balance text-surface/85">{t("landing.hint")}</p>
						<PrivacyLink className="text-base text-surface/70" />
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
		</main>
	);
}

/** Root: picks the view from the URL (`/`, `/screen`, `/join`, `/join/<CODE>`, `/privacy`, dev: `/preview`, `/doodle`). */
export function App() {
	const route = useRoute();
	// The Screen and a phone keep their own Language: switch when the route moves between them (the preview sets its own).
	const device = route.name === "screen" ? "screen" : "phone";
	const preview = route.name === "preview" || route.name === "preview-frame";
	useEffect(() => {
		if (!preview) showLanguage(languageFor(device));
	}, [device, preview]);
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
	if (route.name === "doodle" && DoodlePage)
		return (
			<Suspense>
				<DoodlePage />
			</Suspense>
		);
	if (route.name === "screen") return <Screen />;
	if (route.name === "privacy") return <PrivacyPage />;
	if (route.name === "join") return <Join key={route.code} initialCode={route.code} />;
	return <Landing />;
}
