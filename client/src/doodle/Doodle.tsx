/**
 * Dev-only `/doodle`: draw the Doodle set on a phone. One Word at a time (picture + English label, like a Round),
 * the real canvas and Snapshot JPEG; Save writes `sketch-test/images/<word>__<n>.jpg` through the Vite dev plugin
 * (`client/vite.config.ts`), ready for `bun run sketch`. No Judge call: the set should show how Players draw, not
 * drawings tuned to Santa's live guess.
 *
 * Queue: `?words=bell,wreath` (each wanted `?per=` times, default 4), else the default plan below.
 */
import { WORDS, type WordId } from "@xmas/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { DrawingCanvas } from "../components/DrawingCanvas";
import { Button } from "../components/ui";
import { WordPicture } from "../components/WordPicture";

/** Hard Words: 4 doodles each. */
const HARD: WordId[] = ["bell", "nutcracker", "wreath", "scarf"];
/** Words whose picture or Judge description changes, and their neighbours: 2 each. */
const CHANGED: WordId[] = [
	"polar_bear",
	"mitten",
	"hot_cocoa",
	"ornament",
	"mistletoe",
	"gift",
	"stocking",
	"elf",
	"santa",
];

/** Wanted doodles per Word, in drawing order. */
function plan(search: string): { id: WordId; want: number }[] {
	const params = new URLSearchParams(search);
	const ids = new Set<string>(WORDS.map((w) => w.id));
	const words = params.get("words");
	if (words) {
		const per = Math.max(1, Number(params.get("per")) || 4);
		return words
			.split(",")
			.map((w) => w.trim())
			.filter((w): w is WordId => ids.has(w))
			.map((id) => ({ id, want: per }));
	}
	const rest = WORDS.map((w) => w.id).filter((id) => !HARD.includes(id) && !CHANGED.includes(id));
	return [
		...HARD.map((id) => ({ id, want: 4 })),
		...CHANGED.map((id) => ({ id, want: 2 })),
		...rest.map((id) => ({ id, want: 1 })),
	];
}

/** The Doodle page. */
export function DoodlePage() {
	const queue = useMemo(() => plan(location.search), []);
	const [counts, setCounts] = useState<Record<string, number>>({});
	const [index, setIndex] = useState(0);
	const [canvasKey, setCanvasKey] = useState(0);
	const [status, setStatus] = useState("");
	const [busy, setBusy] = useState(false);
	const jpeg = useRef<Uint8Array<ArrayBuffer> | null>(null);

	useEffect(() => {
		fetch("/__doodle/counts")
			.then((r) => r.json() as Promise<Record<string, number>>)
			.then((c) => {
				setCounts(c);
				// Resume at the first Word that still needs doodles.
				const first = queue.findIndex((q) => (c[q.id] ?? 0) < q.want);
				if (first >= 0) setIndex(first);
			})
			.catch(() => setStatus("Counts unavailable: is this the Vite dev server?"));
	}, [queue]);

	const current = queue[index];
	const word = WORDS.find((w) => w.id === current?.id);
	const done = queue.filter((q) => (counts[q.id] ?? 0) >= q.want).length;

	const freshCanvas = () => {
		jpeg.current = null;
		setCanvasKey((k) => k + 1);
	};

	const goTo = (i: number) => {
		setIndex(((i % queue.length) + queue.length) % queue.length);
		freshCanvas();
	};

	/** Next Word after `from` that still needs doodles; else simply the next one. */
	const nextIndex = (from: number, c: Record<string, number>) => {
		for (let step = 1; step <= queue.length; step++) {
			const i = (from + step) % queue.length;
			const q = queue[i];
			if (q && (c[q.id] ?? 0) < q.want) return i;
		}
		return (from + 1) % queue.length;
	};

	const save = async (then: "again" | "next") => {
		if (!current || !jpeg.current || busy) return;
		setBusy(true);
		try {
			const res = await fetch(`/__doodle/save?word=${current.id}`, {
				method: "POST",
				headers: { "Content-Type": "image/jpeg" },
				body: jpeg.current,
			});
			const body = (await res.json()) as { file?: string; count?: number; error?: string };
			if (!res.ok || !body.file) throw new Error(body.error ?? res.statusText);
			const c = { ...counts, [current.id]: body.count ?? (counts[current.id] ?? 0) + 1 };
			setCounts(c);
			setStatus(`Saved ${body.file}`);
			if (then === "next") goTo(nextIndex(index, c));
			else freshCanvas();
		} catch (e) {
			setStatus(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
		} finally {
			setBusy(false);
		}
	};

	if (!current || !word) return <main className="p-6">No Words in the queue.</main>;
	const saved = counts[current.id] ?? 0;

	return (
		<main className="min-h-dvh flex flex-col gap-3 p-3 max-w-xl mx-auto">
			<header className="flex items-center gap-3">
				<WordPicture wordId={current.id} className="w-20 h-20 shrink-0 bg-paper rounded-card" />
				<div className="flex-1 min-w-0">
					<h1 className="text-2xl font-bold truncate">{word.label.en}</h1>
					<p className={`text-sm ${saved >= current.want ? "text-green-700" : ""}`}>
						{saved}/{current.want} saved · Word {index + 1}/{queue.length} · {done} done
					</p>
				</div>
			</header>

			<DrawingCanvas
				key={canvasKey}
				onSnapshot={(j) => {
					jpeg.current = j;
				}}
			/>

			<div className="flex flex-col gap-2">
				<Button variant="primary" disabled={busy} onClick={() => save("again")}>
					Save, again
				</Button>
				<Button variant="primary" disabled={busy} onClick={() => save("next")}>
					Save, next
				</Button>
				<div className="grid grid-cols-3 gap-2">
					<Button size="sm" variant="danger" onClick={freshCanvas}>
						Clear
					</Button>
					<Button size="sm" onClick={() => goTo(index - 1)}>
						Back
					</Button>
					<Button size="sm" onClick={() => goTo(index + 1)}>
						Skip
					</Button>
				</div>
			</div>
			<p className="text-sm min-h-5" aria-live="polite">
				{status}
			</p>
		</main>
	);
}
