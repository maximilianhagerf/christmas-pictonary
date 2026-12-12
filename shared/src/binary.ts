/**
 * Binary websocket frame convention for JPEG snapshots.
 *
 * - Player → server: the frame is the raw 512×512 JPEG bytes, nothing else.
 *   The server knows the sender from the socket.
 * - Server → Screen: `[1 byte: n = playerId byte length][n bytes: UTF-8 playerId][JPEG bytes]`.
 *   Same frame to a Player after `reconnect`: their own latest Snapshot, to restore the canvas.
 *
 * JSON control messages are always text frames; binary frames are always snapshots.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Build a server → Screen snapshot frame. Throws if playerId is longer than 255 bytes. */
export function encodeSnapshotFrame(playerId: string, jpeg: Uint8Array): Uint8Array {
	const id = encoder.encode(playerId);
	if (id.length > 255) throw new Error("playerId too long for snapshot frame");
	const out = new Uint8Array(1 + id.length + jpeg.length);
	out[0] = id.length;
	out.set(id, 1);
	out.set(jpeg, 1 + id.length);
	return out;
}

/** Parse a server → Screen snapshot frame. Returns `null` if malformed. */
export function decodeSnapshotFrame(frame: ArrayBuffer | Uint8Array): { playerId: string; jpeg: Uint8Array } | null {
	const bytes = frame instanceof Uint8Array ? frame : new Uint8Array(frame);
	if (bytes.length < 1) return null;
	const n = bytes[0] ?? 0;
	if (n === 0 || bytes.length < 1 + n) return null;
	return {
		playerId: decoder.decode(bytes.subarray(1, 1 + n)),
		jpeg: bytes.subarray(1 + n),
	};
}

/** True if the bytes start with the JPEG SOI marker (FF D8). Cheap sanity check for Player frames. */
export function isJpeg(bytes: Uint8Array): boolean {
	return bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

/** Canvas / snapshot side length in pixels. */
export const SNAPSHOT_SIZE = 512;
/** Max accepted snapshot size in bytes. */
export const MAX_SNAPSHOT_BYTES = 512 * 1024;
