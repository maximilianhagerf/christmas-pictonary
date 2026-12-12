import { navigate, useRoute } from "./router";
import { Join } from "./views/Join";
import { Screen } from "./views/Screen";

/** Landing: Join (Player) or Create (Screen). */
function Landing() {
	return (
		<main className="min-h-dvh grid place-items-center bg-green-900 text-white text-center p-8">
			<div className="flex flex-col items-center gap-10 w-full max-w-md">
				<h1 className="text-5xl font-black leading-tight">
					🎄 Christmas Pictionary
					<span className="block text-3xl text-yellow-300 mt-2">vs Jev</span>
				</h1>
				<div className="flex flex-col gap-4 w-full">
					<button
						type="button"
						onClick={() => navigate("/join")}
						className="rounded-2xl bg-red-600 hover:bg-red-500 py-6 text-3xl font-bold shadow-xl"
					>
						Join
					</button>
					<button
						type="button"
						onClick={() => navigate("/screen")}
						className="rounded-2xl bg-white/15 hover:bg-white/25 py-6 text-3xl font-bold shadow-xl"
					>
						Create
					</button>
				</div>
				<p className="text-sm opacity-70">Create on the projector laptop. Join on your phone.</p>
			</div>
		</main>
	);
}

/** Root: picks the view from the URL (`/`, `/screen`, `/join`, `/join/<CODE>`). */
export function App() {
	const route = useRoute();
	if (route.name === "screen") return <Screen />;
	if (route.name === "join") return <Join key={route.code} initialCode={route.code} />;
	return <Landing />;
}
