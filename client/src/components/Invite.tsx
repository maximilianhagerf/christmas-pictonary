import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { copyText } from "../clipboard";
import { shareOrigin } from "../origin";
import { JoinQr, QrIcon } from "./JoinQr";
import { Button, CloseIcon } from "./ui";

/** How long "Link copied" shows on the Share Button. */
const COPIED_MS = 2000;

/**
 * Invite on a Player's phone: a QR Button in the header opens a full page with the join QR, the Room code and
 * "Share link" (the phone's share sheet via Web Share; where there is none, the Join link is copied instead).
 * For people who can't see the Screen. Shown outside drawing, like the Language switch.
 */
export function InviteButton({
	code,
	className = "",
	initialOpen = false,
}: {
	code: string;
	className?: string;
	/** Page open on mount (dev preview). */
	initialOpen?: boolean;
}) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(initialOpen);
	return (
		<>
			<Button
				size="icon"
				className={className}
				aria-label={t("invite.open")}
				title={t("invite.open")}
				onClick={() => setOpen(true)}
			>
				<QrIcon className="w-[1.4em] h-[1.4em]" />
			</Button>
			{/* Into `document.body`: the header's stacking context would trap z-50. */}
			{open && createPortal(<InvitePage code={code} onClose={() => setOpen(false)} />, document.body)}
		</>
	);
}

/** Full-page Invite: title, ✕, join QR (ink on paper), Room code, Share link. */
function InvitePage({ code, onClose }: { code: string; onClose: () => void }) {
	const { t } = useTranslation();
	const url = `${shareOrigin()}/join/${code}`;
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);

	async function share() {
		const data = { title: t("invite.shareTitle", { code }), url };
		if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
			try {
				await navigator.share(data);
				return;
			} catch (e) {
				if (e instanceof DOMException && e.name === "AbortError") return; // closed the share sheet
			}
		}
		if (await copyText(url)) setCopied(true);
	}

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-label={t("invite.title")}
			className="fixed inset-0 z-50 bg-paper overflow-y-auto"
		>
			<main className="min-h-dvh flex flex-col items-center justify-center gap-6 px-6 py-8 text-center">
				<div className="w-full max-w-xs flex items-center gap-3">
					<h1 className="title text-5xl flex-1 text-left">{t("invite.title")}</h1>
					<Button size="icon" onClick={onClose} aria-label={t("common.close")}>
						<CloseIcon className="w-[1.2em] h-[1.2em]" />
					</Button>
				</div>
				<p className="max-w-xs">{t("invite.hint")}</p>
				<JoinQr url={url} className="w-full max-w-xs h-auto aspect-square border-2 border-ink bg-surface p-3" />
				<p className="caps text-6xl tracking-[0.08em]">
					<span className="sr-only">{t("invite.code")}</span>
					{code}
				</p>
				<Button variant="primary" size="lg" className="w-full max-w-xs" onClick={share}>
					{copied ? t("screen.linkCopied") : t("invite.share")}
				</Button>
			</main>
		</div>
	);
}
