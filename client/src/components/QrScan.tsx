import { ROOM_CODE_LENGTH, RoomCodeSchema } from "@xmas/shared";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./ui";

/**
 * Phone QR scanner for the join flow: scan the Screen's join QR without leaving for the camera app.
 * `qr-scanner` (native `BarcodeDetector` where there is one, a worker decoder elsewhere) is loaded on demand.
 * Browsers only give the camera to secure pages, so on plain-HTTP local dev `canScanQr()` is false.
 */

/** True when this browser can open a camera here (HTTPS or localhost, with getUserMedia). */
export function canScanQr(): boolean {
	return window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function";
}

/**
 * Room code from a scanned QR: our join link (`…/join/ABCD`, any host) or a bare 4-letter code; null for anything else.
 * Only a code is taken out, the URL itself is never opened.
 */
export function codeFromQr(data: string): string | null {
	const text = data.trim();
	const bare = text.toUpperCase();
	if (bare.length === ROOM_CODE_LENGTH && RoomCodeSchema.allows(bare)) return bare;
	try {
		const match = new URL(text).pathname.match(/^\/join\/([A-Za-z]+)\/?$/);
		const code = match?.[1]?.toUpperCase();
		return code && RoomCodeSchema.allows(code) ? code : null;
	} catch {
		return null;
	}
}

/** Full-screen rear-camera view; calls `onCode` once with the first Room code it reads. Cancel closes it. */
export function QrScan({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
	const { t } = useTranslation();
	const tRef = useRef(t);
	tRef.current = t;
	const video = useRef<HTMLVideoElement>(null);
	const [error, setError] = useState<string | null>(null);
	const onCodeRef = useRef(onCode);
	onCodeRef.current = onCode;

	useEffect(() => {
		const el = video.current;
		if (!el) return;
		let live = true;
		let done = false;
		let stop = () => {};
		import("qr-scanner")
			.then(({ default: QrScanner }) => {
				if (!live) return;
				const scanner = new QrScanner(
					el,
					(result) => {
						if (done) return;
						const code = codeFromQr(result.data);
						if (!code) {
							setError(tRef.current("scan.notCode"));
							return;
						}
						done = true;
						scanner.stop();
						onCodeRef.current(code);
					},
					{ preferredCamera: "environment", maxScansPerSecond: 8, highlightScanRegion: true, onDecodeError: () => {} },
				);
				stop = () => scanner.destroy();
				return scanner.start();
			})
			.catch(() => live && setError(tRef.current("scan.noCamera")));
		return () => {
			live = false;
			stop();
		};
	}, []);

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-label={t("scan.label")}
			className="fixed inset-0 z-50 bg-ink flex flex-col"
		>
			<div className="relative flex-1 min-h-0">
				<video ref={video} muted className="absolute inset-0 w-full h-full object-cover" />
			</div>
			<div className="bg-paper p-4 flex flex-col gap-3">
				<p
					className={error ? "font-medium bg-accent-2 text-paper px-4 py-3" : "text-center"}
					role={error ? "alert" : undefined}
				>
					{error ?? t("scan.point")}
				</p>
				<Button size="lg" onClick={onClose}>
					{t("common.cancel")}
				</Button>
			</div>
		</div>
	);
}
