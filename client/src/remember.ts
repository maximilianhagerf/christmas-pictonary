/**
 * The Player's last name + Avatar, kept on this phone only (localStorage), so the join form comes pre-filled.
 * Never sent anywhere on its own: it only fills the form the Player submits.
 */
import { AVATAR_IDS, type AvatarId, NAME_MAX } from "@xmas/shared";

const KEY = "xmas.me";

export type Remembered = { name: string; avatarId: AvatarId | null };

/** Last name + Avatar on this phone; empty name / null Avatar when nothing (valid) is stored. */
export function readRemembered(): Remembered {
	try {
		const raw = localStorage.getItem(KEY);
		const s = raw ? (JSON.parse(raw) as Partial<Remembered>) : {};
		const name = typeof s.name === "string" ? s.name.slice(0, NAME_MAX) : "";
		const avatarId = AVATAR_IDS.find((id) => id === s.avatarId) ?? null;
		return { name, avatarId };
	} catch {
		return { name: "", avatarId: null };
	}
}

/** Remember name + Avatar for the next join. */
export function saveRemembered(me: { name: string; avatarId: AvatarId }): void {
	try {
		localStorage.setItem(KEY, JSON.stringify({ name: me.name, avatarId: me.avatarId }));
	} catch {
		// storage full / blocked: the form just starts empty next time
	}
}
