/**
 * Game gallery, kept on the Screen only: every Player's last Snapshot of every Round of the current Game, in
 * IndexedDB (JPEG Blobs; localStorage is too small). Written when a Round's results show, read by the gallery
 * modal at the end of the Game, tossed when the next Game or a new Room starts. Survives a Screen refresh.
 * Every call fails soft: no IndexedDB (private mode, old browser) just means an empty gallery.
 */
import type { WordId } from "@xmas/shared";

/** One drawing in the gallery. */
export type GalleryDrawing = {
	room: string;
	game: number;
	round: number;
	wordId: WordId;
	playerId: string;
	/** Won the Round. */
	winner: boolean;
	jpeg: Blob;
};

const DB = "xmas-gallery";
const STORE = "drawings";

let opening: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
	opening ??= new Promise((resolve) => {
		if (typeof indexedDB === "undefined") return resolve(null);
		const req = indexedDB.open(DB, 1);
		req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: ["room", "game", "round", "playerId"] });
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => resolve(null);
	});
	return opening;
}

/** Run one transaction on the store; resolves with `fn`'s request result, or `fallback` on any failure. */
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest, fallback: T): Promise<T> {
	const d = await db();
	if (!d) return fallback;
	return new Promise((resolve) => {
		try {
			const req = fn(d.transaction(STORE, mode).objectStore(STORE));
			req.onsuccess = () => resolve(req.result as T);
			req.onerror = () => resolve(fallback);
		} catch {
			resolve(fallback);
		}
	});
}

/** Store (or overwrite) one Player's drawing for a Round. */
export function saveDrawing(d: GalleryDrawing): Promise<unknown> {
	return run("readwrite", (s) => s.put(d), null);
}

/** Every drawing of one Game, by Round then winner first. */
export async function loadGallery(room: string, game: number): Promise<GalleryDrawing[]> {
	const all = await run<GalleryDrawing[]>("readonly", (s) => s.getAll(), []);
	return all
		.filter((d) => d.room === room && d.game === game)
		.sort((a, b) => a.round - b.round || Number(b.winner) - Number(a.winner));
}

/** Toss every drawing except those of `keep` (pass nothing to toss all). */
export async function pruneGallery(keep?: { room: string; game: number }): Promise<void> {
	const all = await run<GalleryDrawing[]>("readonly", (s) => s.getAll(), []);
	for (const d of all) {
		if (keep && d.room === keep.room && d.game === keep.game) continue;
		await run("readwrite", (s) => s.delete([d.room, d.game, d.round, d.playerId]), null);
	}
}
