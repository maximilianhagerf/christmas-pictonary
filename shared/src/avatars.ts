/**
 * The 10 preset avatars: a Christmas character face (`/art/avatars/<id>.webp`) on a flat palette circle.
 * Each may be used by one Player per room, which caps a room at 10 Players.
 */
export const AVATARS = [
	{ id: "a1", name: "Reindeer", color: "#1d5236" },
	{ id: "a2", name: "Elf", color: "#f2cf2a" },
	{ id: "a3", name: "Snowman", color: "#c62a2a" },
	{ id: "a4", name: "Gingerbread", color: "#1d5236" },
	{ id: "a5", name: "Penguin", color: "#f2cf2a" },
	{ id: "a6", name: "Polar bear", color: "#c62a2a" },
	{ id: "a7", name: "Mrs. Claus", color: "#1d5236" },
	{ id: "a8", name: "Nutcracker", color: "#f2cf2a" },
	{ id: "a9", name: "Robin", color: "#1d5236" },
	{ id: "a10", name: "Christmas tree", color: "#c62a2a" },
] as const;

/** Avatar id, `"a1"`..`"a10"`. */
export type AvatarId = (typeof AVATARS)[number]["id"];

/** All avatar ids. */
export const AVATAR_IDS: readonly AvatarId[] = AVATARS.map((a) => a.id);

/** Max Players per room (one per avatar). */
export const MAX_PLAYERS = AVATARS.length;
