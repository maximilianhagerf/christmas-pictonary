/**
 * JSON websocket messages (text frames), both directions. Snapshots go as binary frames, see `binary.ts`.
 * Validate every inbound message with `parseClientMessage` / `parseServerMessage`.
 */
import { type } from "arktype";
import { AvatarIdSchema, GuessSchema, PlayerNameSchema, RoomCodeSchema, RoomSchema } from "./state";

// ---------- client → server ----------

export const ClientMessageSchema = type.or(
	/** Screen creates a room and becomes host. */
	{ type: "'create_room'" },
	/** Player checks a code before picking an avatar. Answer: `room_info` or `error`. */
	{ type: "'lookup_room'", code: RoomCodeSchema },
	/** Player joins with name + avatar. Answer: `joined` + `room_state`, or `error`. */
	{ type: "'join'", code: RoomCodeSchema, name: PlayerNameSchema, avatarId: AvatarIdSchema },
	/** Joined Player switches to a free avatar. Answer: `room_state`, or `error` (`avatar_taken`). */
	{ type: "'choose_avatar'", avatarId: AvatarIdSchema },
	/**
	 * Reconnect with the session token from localStorage (Player or Screen). Answer: `joined` (Player) or
	 * `room_created` (Screen), then `room_state` and the latest Snapshot(s); or `error` (`session_expired`).
	 */
	{ type: "'reconnect'", code: RoomCodeSchema, token: "string" },
	/** Heartbeat every few seconds. Answer: `pong`. No `pong` in time = dead socket, reconnect. */
	{ type: "'ping'" },
	/** Host only. */
	{ type: "'start_round'" },
	/** Host only, after the last Round (`final`): new Game in the same Room with the same Players, back to lobby. */
	{ type: "'play_again'" },
);
export type ClientMessage = typeof ClientMessageSchema.infer;

// ---------- server → client ----------

export const ErrorCodeSchema = type(
	"'room_not_found' | 'room_full' | 'avatar_taken' | 'invalid_message' | 'not_host' | 'bad_state' | 'session_expired' | 'name_taken' | 'santa_asleep' | 'server_busy' | 'rate_limited'",
);
export type ErrorCode = typeof ErrorCodeSchema.infer;

export const ServerMessageSchema = type.or(
	/** Sent to the Screen after `create_room` or a host `reconnect`. Store `token` to reconnect as host. */
	{ type: "'room_created'", code: RoomCodeSchema, token: "string" },
	{ type: "'room_info'", code: RoomCodeSchema, takenAvatarIds: AvatarIdSchema.array(), full: "boolean" },
	/**
	 * Sent to a Player after `join`/`reconnect`. Store `token` in localStorage. A `join` whose name matches a
	 * disconnected Player takes that Player over (same id, score, Avatar).
	 */
	{ type: "'joined'", playerId: "string", token: "string" },
	/** Full room state; sent on every change. */
	{ type: "'room_state'", room: RoomSchema },
	/** A Player's newest Jev judgement (also reflected in `room_state`). */
	{ type: "'guess'", playerId: "string", guess: GuessSchema },
	/** Text detected in a Player's drawing: show the naughty flash. */
	{ type: "'naughty'", playerId: "string" },
	{ type: "'error'", code: ErrorCodeSchema, message: "string" },
	/** Heartbeat answer to `ping`. */
	{ type: "'pong'" },
);
export type ServerMessage = typeof ServerMessageSchema.infer;

/** Result of parsing an inbound message. */
export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function parseWith<T>(schema: (data: unknown) => unknown, raw: string): Parsed<T> {
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return { ok: false, error: "invalid JSON" };
	}
	const out = schema(data);
	if (out instanceof type.errors) return { ok: false, error: out.summary };
	return { ok: true, value: out as T };
}

/** Parse + validate a client → server text frame. */
export function parseClientMessage(raw: string): Parsed<ClientMessage> {
	return parseWith<ClientMessage>(ClientMessageSchema, raw);
}

/** Parse + validate a server → client text frame. */
export function parseServerMessage(raw: string): Parsed<ServerMessage> {
	return parseWith<ServerMessage>(ServerMessageSchema, raw);
}
