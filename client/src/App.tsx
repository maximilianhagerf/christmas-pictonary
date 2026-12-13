import { navigate, useRoute } from "./router";
import { Join } from "./views/Join";
import { Screen } from "./views/Screen";

/** Landing: Join (Player, on a phone) or Create (Screen, on the projector laptop). */
function Landing() {
	return (
		<main className="min-h-dvh grid place-items-center p-6">
			<div className="flex flex-col gap-8 w-full max-w-md">
				<h1 className="caps text-7xl sm:text-8xl max-w-none">Christmas Pictionary.</h1>
				<div className="flex flex-col gap-4">
					<button type="button" onClick={() => navigate("/join")} className="btn btn-primary text-4xl min-h-20">
						Join
					</button>
					<button type="button" onClick={() => navigate("/screen")} className="btn text-4xl min-h-20">
						Create
					</button>
				</div>
				<p className="text-muted">Create on the projector laptop. Join on your phone.</p>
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
