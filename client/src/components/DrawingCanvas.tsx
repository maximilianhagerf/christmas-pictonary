/**
 * Square drawing canvas. Fixed 512×512 backing surface (`SNAPSHOT_SIZE`), CSS-scaled to fit its container.
 * Pointer events only (mouse, finger, stylus); `touch-action: none` stops page scroll/zoom while drawing.
 * Surface is filled white first so exported JPEGs have a white (not black) background.
 * On every pointer lift the surface is exported as a JPEG and handed to `onSnapshot`.
 * Reconnect: `restore` (the server's copy of my latest Snapshot) is painted onto a still-blank canvas (page was
 * reloaded); when `resync` changes and I have drawn, the current drawing is sent again (server may have missed it).
 * Clear: when `clear` changes after mount the surface goes back to white and the blank canvas is sent as a Snapshot,
 * so the Screen and Santa see it too.
 */
import { SNAPSHOT_SIZE } from "@xmas/shared";
import { type PointerEvent, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

/** Default ink colour (tools come later). */
export const BRUSH_COLOR = "#111827";
/** Default brush width in surface pixels. */
export const BRUSH_WIDTH = 10;
/** JPEG export quality. */
const JPEG_QUALITY = 0.8;

/** Fill the whole surface white. */
function clearWhite(ctx: CanvasRenderingContext2D) {
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, SNAPSHOT_SIZE, SNAPSHOT_SIZE);
}

/** Export a canvas as 512×512 JPEG bytes. */
export function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array<ArrayBuffer> | null> {
	return new Promise((resolve) => {
		canvas.toBlob(
			(blob) => {
				if (!blob) return resolve(null);
				blob.arrayBuffer().then(
					(buf) => resolve(new Uint8Array(buf)),
					() => resolve(null),
				);
			},
			"image/jpeg",
			JPEG_QUALITY,
		);
	});
}

/** Drawing surface. `onSnapshot` receives JPEG bytes after each stroke; `disabled` ignores input. */
export function DrawingCanvas({
	onSnapshot,
	restore = null,
	resync = 0,
	clear = 0,
	disabled = false,
	className = "",
}: {
	onSnapshot: (jpeg: Uint8Array<ArrayBuffer>) => void;
	/** JPEG to paint if nothing was drawn here yet. */
	restore?: Uint8Array | null;
	/** Bump to resend the current drawing (if any). */
	resync?: number;
	/** Bump to wipe the canvas (and send the blank Snapshot); the value at mount is ignored. */
	clear?: number;
	disabled?: boolean;
	className?: string;
}) {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	/** Something is on the canvas (drawn here or restored). */
	const dirty = useRef(false);
	const activePointer = useRef<number | null>(null);
	const last = useRef<{ x: number; y: number } | null>(null);
	const onSnapshotRef = useRef(onSnapshot);
	onSnapshotRef.current = onSnapshot;

	useEffect(() => {
		const ctx = canvasRef.current?.getContext("2d");
		if (ctx) clearWhite(ctx);
	}, []);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!restore || !canvas || dirty.current) return;
		let live = true;
		const blob = new Blob([new Uint8Array(restore)], { type: "image/jpeg" });
		createImageBitmap(blob).then(
			(img) => {
				const ctx = canvas.getContext("2d");
				if (!live || !ctx || dirty.current) return;
				ctx.drawImage(img, 0, 0, SNAPSHOT_SIZE, SNAPSHOT_SIZE);
				dirty.current = true;
			},
			() => {},
		);
		return () => {
			live = false;
		};
	}, [restore]);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (resync === 0 || !canvas || !dirty.current) return;
		canvasToJpeg(canvas).then((jpeg) => {
			if (jpeg) onSnapshotRef.current(jpeg);
		});
	}, [resync]);

	/** `clear` value already handled: a fresh canvas (new Round) must not wipe itself for an older Clear. */
	const handledClear = useRef(clear);
	useEffect(() => {
		const canvas = canvasRef.current;
		const ctx = canvas?.getContext("2d");
		if (clear === handledClear.current || !canvas || !ctx) return;
		handledClear.current = clear;
		clearWhite(ctx);
		dirty.current = false;
		activePointer.current = null;
		last.current = null;
		canvasToJpeg(canvas).then((jpeg) => {
			if (jpeg) onSnapshotRef.current(jpeg);
		});
	}, [clear]);

	// iOS Safari: block gesture zoom + touch scroll that touch-action alone does not always stop.
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const stop = (e: Event) => e.preventDefault();
		canvas.addEventListener("touchstart", stop, { passive: false });
		canvas.addEventListener("touchmove", stop, { passive: false });
		canvas.addEventListener("gesturestart", stop);
		return () => {
			canvas.removeEventListener("touchstart", stop);
			canvas.removeEventListener("touchmove", stop);
			canvas.removeEventListener("gesturestart", stop);
		};
	}, []);

	/** Pointer position in surface (512px) coordinates. */
	const toSurface = (e: PointerEvent<HTMLCanvasElement>) => {
		const rect = e.currentTarget.getBoundingClientRect();
		return {
			x: ((e.clientX - rect.left) / rect.width) * SNAPSHOT_SIZE,
			y: ((e.clientY - rect.top) / rect.height) * SNAPSHOT_SIZE,
		};
	};

	const segment = (from: { x: number; y: number }, to: { x: number; y: number }) => {
		const ctx = canvasRef.current?.getContext("2d");
		if (!ctx) return;
		ctx.strokeStyle = BRUSH_COLOR;
		ctx.lineWidth = BRUSH_WIDTH;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.beginPath();
		ctx.moveTo(from.x, from.y);
		ctx.lineTo(to.x, to.y);
		ctx.stroke();
	};

	const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
		if (disabled || activePointer.current !== null) return;
		if (e.pointerType === "mouse" && e.button !== 0) return;
		e.preventDefault();
		e.currentTarget.setPointerCapture(e.pointerId);
		activePointer.current = e.pointerId;
		dirty.current = true;
		const p = toSurface(e);
		last.current = p;
		segment(p, p); // dot on tap
	};

	const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
		if (activePointer.current !== e.pointerId || !last.current) return;
		e.preventDefault();
		const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
		const points = events.length > 0 ? events : [e.nativeEvent];
		const rect = e.currentTarget.getBoundingClientRect();
		for (const pe of points) {
			const p = {
				x: ((pe.clientX - rect.left) / rect.width) * SNAPSHOT_SIZE,
				y: ((pe.clientY - rect.top) / rect.height) * SNAPSHOT_SIZE,
			};
			segment(last.current, p);
			last.current = p;
		}
	};

	const onUp = useCallback((e: PointerEvent<HTMLCanvasElement>) => {
		if (activePointer.current !== e.pointerId) return;
		activePointer.current = null;
		last.current = null;
		const canvas = canvasRef.current;
		if (!canvas) return;
		canvasToJpeg(canvas).then((jpeg) => {
			if (jpeg) onSnapshotRef.current(jpeg);
		});
	}, []);

	const { t } = useTranslation();
	return (
		<canvas
			ref={canvasRef}
			width={SNAPSHOT_SIZE}
			height={SNAPSHOT_SIZE}
			onPointerDown={onDown}
			onPointerMove={onMove}
			onPointerUp={onUp}
			onPointerCancel={onUp}
			onContextMenu={(e) => e.preventDefault()}
			aria-label={t("stage.canvas")}
			className={`block aspect-square w-full bg-white border-2 border-ink rounded-card select-none ${disabled ? "opacity-60" : "cursor-crosshair"} ${className}`}
			style={{ touchAction: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}
		/>
	);
}
