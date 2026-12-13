/**
 * Game wins, kept on the Screen only (localStorage): how many Games each Player has won in this Room.
 * Counted once per Game when the Screen sees it end; every Player tied on the top score gets a win, and a Game
 * where nobody scored has no winner. A different Room starts from zero.
 */
import type { Player, Room } from "@xmas/shared";
import { useEffect, useState } from "react";

const KEY = "xmas.wins";

type Stored = { room: string; counted: number[]; wins: Record<string, number> };

function read(): Stored | null {
	try {
		const raw = localStorage.getItem(KEY);
		return raw ? (JSON.parse(raw) as Stored) : null;
	} catch {
		return null;
	}
}

/** Players who won a finished Game: everyone on the top score, nobody if that score is 0. */
export function gameWinners(players: readonly Player[]): string[] {
	const top = Math.max(0, ...players.map((p) => p.score));
	return top > 0 ? players.filter((p) => p.score === top).map((p) => p.id) : [];
}

/**
 * Pure tally step: `stored` with `room`'s Game counted if it just ended (phase `final`) and wasn't counted yet.
 * A different Room code starts a fresh tally.
 */
export function tallyWins(stored: Stored | null, room: Room): Stored {
	const cur = stored?.room === room.code ? stored : { room: room.code, counted: [], wins: {} };
	if (room.phase !== "final" || cur.counted.includes(room.gameNumber)) return cur;
	const wins = { ...cur.wins };
	for (const id of gameWinners(room.players)) wins[id] = (wins[id] ?? 0) + 1;
	return { room: room.code, counted: [...cur.counted, room.gameNumber], wins };
}

/** Game wins per playerId for this Room; counts the Game when it ends. */
export function useGameWins(room: Room | null): Record<string, number> {
	const [wins, setWins] = useState<Record<string, number>>(() => {
		const s = read();
		return room && s?.room === room.code ? s.wins : {};
	});
	useEffect(() => {
		if (!room) return;
		const next = tallyWins(read(), room);
		try {
			localStorage.setItem(KEY, JSON.stringify(next));
		} catch {
			// storage full / blocked: wins just aren't remembered
		}
		setWins(next.wins);
	}, [room]);
	return wins;
}
