import { LANGUAGES, type Language } from "@xmas/shared";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { type Device, LANGUAGE_NAMES, useLanguage } from "../i18n";
import { Flag } from "./Flag";
import { Button, Modal } from "./ui";

/** The three Languages as big flag Buttons, native name under each; `highlight` gets the gold face. */
function FlagButtons({
	highlight,
	onPick,
	row = false,
}: {
	highlight: Language;
	onPick: (lng: Language) => void;
	row?: boolean;
}) {
	return (
		<div className={`flex gap-5 ${row ? "flex-row justify-center" : "flex-col items-stretch"}`}>
			{LANGUAGES.map((lng) => (
				<Button
					key={lng}
					size="lg"
					variant={lng === highlight ? "primary" : "secondary"}
					aria-pressed={lng === highlight}
					lang={lng === "es" ? "es-419" : lng}
					onClick={() => onPick(lng)}
				>
					<span className="flex flex-col items-center gap-2 py-1">
						<Flag lang={lng} className={row ? "w-[8vw] h-auto" : "w-28 h-auto"} />
						<span>{LANGUAGE_NAMES[lng]}</span>
					</span>
				</Button>
			))}
		</div>
	);
}

/**
 * Phone, first visit (before the room code): full page of three big flag Buttons. The browser's Language is
 * pre-highlighted, but nothing is chosen until a tap. The title is in all three Languages: nothing is chosen yet.
 */
export function LanguagePage({ suggested, onPick }: { suggested: Language; onPick: (lng: Language) => void }) {
	return (
		<main className="min-h-dvh flex flex-col items-center justify-center gap-8 px-6 py-8">
			<h1 className="title text-5xl text-center">
				Language
				<span className="block text-3xl">Språk · Idioma</span>
			</h1>
			<div className="w-full max-w-xs">
				<FlagButtons highlight={suggested} onPick={onPick} />
			</div>
		</main>
	);
}

/**
 * Small flag Button showing the current Language; a tap opens the three flags to switch (remembered for `device`).
 * Phones show it outside drawing; the Screen in the lobby and between Rounds.
 */
export function LanguageButton({
	device,
	className = "",
	initialOpen = false,
}: {
	device: Device;
	className?: string;
	/** Picker open on mount (dev preview). */
	initialOpen?: boolean;
}) {
	const { t } = useTranslation();
	const { language, choose } = useLanguage(device);
	const [open, setOpen] = useState(initialOpen);
	const pick = (lng: Language) => {
		choose(lng);
		setOpen(false);
	};
	return (
		<>
			<Button
				size="icon"
				className={className}
				aria-label={t("language.change")}
				title={t("language.change")}
				onClick={() => setOpen(true)}
			>
				<Flag lang={language} className="w-[1.6em] h-auto" />
			</Button>
			{open &&
				(device === "screen" ? (
					<Modal title={t("language.change")} onClose={() => setOpen(false)}>
						<div className="py-[1vw] text-[1.6vw]">
							<FlagButtons highlight={language} onPick={pick} row />
						</div>
					</Modal>
				) : (
					// Into `document.body`: the button sits in the top band, whose stacking context would trap z-50.
					createPortal(
						<div
							role="dialog"
							aria-modal="true"
							aria-label={t("language.change")}
							className="fixed inset-0 z-50 bg-paper"
						>
							<LanguagePage suggested={language} onPick={pick} />
						</div>,
						document.body,
					)
				))}
		</>
	);
}
