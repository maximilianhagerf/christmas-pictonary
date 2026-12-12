import { WORDS } from "@xmas/shared";

/** Placeholder app. The client lane builds the real Player / Screen views. */
export function App() {
	return (
		<main className="min-h-dvh grid place-items-center bg-green-900 text-white text-center p-8">
			<div>
				<h1 className="text-4xl font-bold">🎄 Christmas Pictionary vs Jev</h1>
				<p className="mt-4 opacity-80">Placeholder. {WORDS.length} words loaded from the shared contract.</p>
			</div>
		</main>
	);
}
