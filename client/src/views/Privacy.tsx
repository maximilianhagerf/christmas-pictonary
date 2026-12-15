/**
 * Privacy page (`/privacy`): what the game keeps on the device, on the server while a Room lives, and what goes to the
 * Judge's provider. No cookie banner: nothing is stored beyond what the game needs (CONTEXT.md "Privacy page").
 * Text in the phone's Language; the controller's name and email are not translated.
 */
import { useTranslation } from "react-i18next";
import { LanguageButton } from "../components/LanguagePicker";
import { BackIcon, Button, TopBand } from "../components/ui";

/** Who runs the game (the GDPR controller) and where to reach them. */
const OWNER = "Maximilian Hagerf";
const EMAIL = "maximilian.hagerf@gmail.com";

const SECTIONS = ["intro", "device", "server", "judge", "camera", "kids", "rights"] as const;

/** Leave the page: back where the Player came from, or the Landing if they opened the link directly. */
function goBack() {
	if (history.length > 1) history.back();
	else location.assign("/");
}

export function PrivacyPage() {
	const { t } = useTranslation();
	return (
		<main className="min-h-dvh flex flex-col">
			<TopBand className="mx-auto w-full max-w-2xl px-6 pt-5 pb-3 flex flex-col items-start gap-3">
				<div className="w-full flex items-center justify-between gap-3">
					<Button size="sm" onClick={goBack}>
						<BackIcon className="w-[1em] h-[1em]" />
						{t("common.back")}
					</Button>
					<LanguageButton device="phone" className="text-base" />
				</div>
				<h1 className="title text-6xl">{t("privacy.title")}</h1>
			</TopBand>
			<article className="w-full max-w-2xl mx-auto px-6 py-8 flex flex-col gap-7 text-lg leading-relaxed">
				{SECTIONS.map((s) => (
					<section key={s} className="flex flex-col gap-2">
						<h2 className="caps text-2xl">{t(`privacy.${s}H`)}</h2>
						<p className="text-pretty">{s === "rights" ? <RightsText /> : t(`privacy.${s}`, { owner: OWNER })}</p>
					</section>
				))}
				<p className="text-muted text-base">{t("privacy.updated")}</p>
			</article>
		</main>
	);
}

/** The rights paragraph with the email as a mailto link. */
function RightsText() {
	const { t } = useTranslation();
	const [before, after = ""] = t("privacy.rights", { email: "\u0000" }).split("\u0000");
	return (
		<>
			{before}
			<a className="underline font-semibold break-all" href={`mailto:${EMAIL}`}>
				{EMAIL}
			</a>
			{after}
		</>
	);
}

/** Small "Privacy" link for page footers. */
export function PrivacyLink({ className = "" }: { className?: string }) {
	const { t } = useTranslation();
	return (
		<a href="/privacy" className={`underline underline-offset-4 ${className}`}>
			{t("privacy.link")}
		</a>
	);
}
