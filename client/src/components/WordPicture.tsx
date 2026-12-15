import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./ui";

/** Where a Word picture is served from: one file per Word id, the same for every Language. */
export function wordPictureSrc(wordId: string): string {
	return `/words/${wordId}.webp`;
}

/**
 * The Word picture: an example of the Word, so Players who can't read know what to draw. Renders nothing when the
 * file is missing (a new Word whose picture isn't made yet). Decorative: the Word's label always sits beside it.
 */
export function WordPicture({ wordId, className = "" }: { wordId: string; className?: string }) {
	return <WordPictureImg key={wordId} wordId={wordId} className={className} />;
}

function WordPictureImg({ wordId, className }: { wordId: string; className: string }) {
	const [missing, setMissing] = useState(false);
	if (missing) return null;
	return (
		<img
			src={wordPictureSrc(wordId)}
			alt=""
			draggable={false}
			onError={() => setMissing(true)}
			className={`object-contain ${className}`}
		/>
	);
}

/**
 * Phone: the Word picture as a small Button beside the Word; a tap opens it big over everything, a tap anywhere closes
 * it. Nothing at all when the picture is missing.
 */
export function WordPictureButton({ wordId }: { wordId: string }) {
	const { t } = useTranslation();
	const [missing, setMissing] = useState<string | null>(null);
	const [open, setOpen] = useState(false);
	if (missing === wordId) return null;
	return (
		<>
			<Button size="icon" className="shrink-0" aria-label={t("stage.showPicture")} onClick={() => setOpen(true)}>
				<img
					src={wordPictureSrc(wordId)}
					alt=""
					draggable={false}
					onError={() => setMissing(wordId)}
					className="w-20 h-20 object-contain"
				/>
			</Button>
			{open && (
				<button
					type="button"
					aria-label={t("common.close")}
					onClick={() => setOpen(false)}
					className="fixed inset-0 z-40 grid place-items-center bg-ink/85 p-6 cursor-default"
				>
					<img
						src={wordPictureSrc(wordId)}
						alt={t("stage.picture")}
						draggable={false}
						className="w-full max-w-[min(90vw,70dvh)] aspect-square object-contain bg-paper border-2 border-ink p-4"
					/>
				</button>
			)}
		</>
	);
}
