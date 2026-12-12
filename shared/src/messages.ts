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
	/** Rejoin with session token from localStorage (Player or Screen). */
	{ type: "'reconnect'", code: RoomCodeSchema, token: "string" },
	/** Host only. */
	{ type: "'start_round'" },
);
export type ClientMessage = typeof ClientMessageSchema.infer;

// ---------- server → client ----------

export const ErrorCodeSchema = type(
	"'room_not_found' | 'room_full' | 'avatar_taken' | 'invalid_message' | 'not_host' | 'bad_state' | 'session_expired'",
);
export type ErrorCode = typeof ErrorCodeSchema.infer;

export const ServerMessageSchema = type.or(
	/** Sent to the Screen after `create_room`. Store `token` to reconnect as host. */
	{ type: "'room_created'", code: RoomCodeSchema, token: "string" },
	{ type: "'room_info'", code: RoomCodeSchema, takenAvatarIds: AvatarIdSchema.array(), full: "boolean" },
	/** Sent to a Player after `join`/`reconnect`. Store `token` in localStorage. */
	{ type: "'joined'", playerId: "string", token: "string" },
	/** Full room state; sent on every change. */
	{ type: "'room_state'", room: RoomSchema },
	/** A Player's newest Jev judgement (also reflected in `room_state`). */
	{ type: "'guess'", playerId: "string", guess: GuessSchema },
	/** Text detected in a Player's drawing: show the cheater flash. */
	{ type: "'cheater'", playerId: "string" },
	{ type: "'error'", code: ErrorCodeSchema, message: "string" },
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
