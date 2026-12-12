/**
 * The 10 preset avatars (smiley on a gradient). Each may be used by one Player per room,
 * which caps a room at 10 Players.
 */
export const AVATARS = [
	{ id: "a1", emoji: "😀", from: "#ef4444", to: "#f97316" },
	{ id: "a2", emoji: "😎", from: "#f59e0b", to: "#eab308" },
	{ id: "a3", emoji: "🤪", from: "#84cc16", to: "#22c55e" },
	{ id: "a4", emoji: "😇", from: "#10b981", to: "#14b8a6" },
	{ id: "a5", emoji: "🥳", from: "#06b6d4", to: "#3b82f6" },
	{ id: "a6", emoji: "🤓", from: "#6366f1", to: "#8b5cf6" },
	{ id: "a7", emoji: "😜", from: "#a855f7", to: "#d946ef" },
	{ id: "a8", emoji: "🤠", from: "#ec4899", to: "#f43f5e" },
	{ id: "a9", emoji: "😺", from: "#64748b", to: "#0ea5e9" },
	{ id: "a10", emoji: "🥶", from: "#0284c7", to: "#a5f3fc" },
] as const;

/** Avatar id, `"a1"`..`"a10"`. */
export type AvatarId = (typeof AVATARS)[number]["id"];

/** All avatar ids. */
export const AVATAR_IDS: readonly AvatarId[] = AVATARS.map((a) => a.id);

/** Max Players per room (one per avatar). */
export const MAX_PLAYERS = AVATARS.length;
