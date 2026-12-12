/**
 * Connection UI shared by Screen and Player:
 * - `readSession` / `saveSession` / `clearSession`: the `{ code, token }` kept in localStorage for Reconnect.
 * - `ConnectionOverlay`: shown while the socket is down; says it is reconnecting and offers **Reconnect now**.
 */
import type { SocketStatus } from "../ws";

/** Stored session for Reconnect. Players also keep their `playerId`. */
export type Session = { code: string; token: string; playerId?: string };

/** Read a stored session, or null if missing / malformed. */
export function readSession(key: string): Session | null {
	try {
		const raw = localStorage.getItem(key);
		if (!raw) return null;
		const s = JSON.parse(raw) as Partial<Session>;
		return typeof s.code === "string" && typeof s.token === "string" ? (s as Session) : null;
	} catch {
		return null;
	}
}

/** Store a session for later Reconnect. */
export function saveSession(key: string, session: Session): void {
	localStorage.setItem(key, JSON.stringify(session));
}

/** Forget a session (expired, or the host starts a new game). */
export function clearSession(key: string): void {
	localStorage.removeItem(key);
}

/**
 * "Reconnecting…" overlay with a **Reconnect now** button, hidden while the socket is open.
 * `variant`: `screen` = small corner card (projector keeps showing the game), `phone` = full overlay that also
 * blocks drawing.
 */
export function ConnectionOverlay({
	status,
	onReconnect,
	variant,
}: {
	status: SocketStatus;
	onReconnect: () => void;
	variant: "screen" | "phone";
}) {
	if (status === "open") return null;
	const label = status === "connecting" ? "Connecting…" : "Connection lost. Retrying…";
	const button = (
		<button
			type="button"
			onClick={onReconnect}
			className="rounded-full bg-white text-green-950 font-black px-5 py-2 shadow-lg active:scale-95"
		>
			Reconnect now
		</button>
	);
	if (variant === "screen")
		return (
			<div
				role="status"
				className="fixed bottom-[1.5vw] right-[1.5vw] z-50 flex items-center gap-4 rounded-2xl bg-red-700 px-5 py-3 text-white shadow-2xl"
			>
				<span className="font-bold animate-pulse">{label}</span>
				{button}
			</div>
		);
	return (
		<div
			role="status"
			className="fixed inset-0 z-50 grid place-items-center bg-green-950/80 backdrop-blur-sm text-white p-6"
		>
			<div className="flex flex-col items-center gap-4 text-center">
				<p className="text-2xl font-black animate-pulse">{label}</p>
				<p className="opacity-80">Your drawing and points are safe.</p>
				{button}
			</div>
		</div>
	);
}
