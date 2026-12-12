import QRCode from "qrcode";
import { useEffect, useState } from "react";

/** QR code for `url` on a white card (phones scan it to join). Renders nothing until generated. */
export function JoinQr({ url, className = "" }: { url: string; className?: string }) {
	const [src, setSrc] = useState<string | null>(null);
	useEffect(() => {
		let live = true;
		QRCode.toDataURL(url, { margin: 1, width: 512, errorCorrectionLevel: "M" })
			.then((d) => live && setSrc(d))
			.catch(() => live && setSrc(null));
		return () => {
			live = false;
		};
	}, [url]);
	if (!src) return null;
	return <img src={src} alt={`QR code to join: ${url}`} className={`rounded-[1vw] bg-white p-[0.6vw] ${className}`} />;
}
