/**
 * Language setup: one i18next instance (ICU message format) holding English, Swedish and Latin American Spanish.
 * Phones and the Screen each keep their own Language on the device (localStorage), never sent to the server: the
 * Judge always works in English.
 * - Phone: chosen on the first visit (`LanguagePicker`, the browser's language pre-highlighted), then remembered.
 * - Screen: English unless the host picks another one.
 * `useLanguage` reads and changes it; `useWordLabel` gives a Word's label in it.
 */
import { getWord, LANGUAGES, type Language } from "@xmas/shared";
import i18n from "i18next";
import ICU from "i18next-icu";
import { initReactI18next, useTranslation } from "react-i18next";
import { en } from "./en";
import { es } from "./es";
import { sv } from "./sv";

/** Which device the Language belongs to: a phone (Player) or the Screen. */
export type Device = "phone" | "screen";

const KEY: Record<Device, string> = { phone: "xmas.lang", screen: "xmas.screenLang" };

/** Native name of each Language, shown under its flag (never translated). */
export const LANGUAGE_NAMES: Record<Language, string> = { en: "English", sv: "Svenska", es: "Español" };

/** `<html lang>` per Language: Spanish is Latin American. */
const HTML_LANG: Record<Language, string> = { en: "en", sv: "sv", es: "es-419" };

/** `value` as a Language, or null. */
export function asLanguage(value: unknown): Language | null {
	return LANGUAGES.find((l) => l === value) ?? null;
}

/** The Language stored on this device for `device`, or null when none was chosen yet. */
export function storedLanguage(device: Device): Language | null {
	try {
		return asLanguage(localStorage.getItem(KEY[device]));
	} catch {
		return null;
	}
}

/** First Language the browser asks for (`sv-SE` → sv), else English. Only pre-highlights a flag. */
export function browserLanguage(): Language {
	for (const tag of navigator.languages ?? [navigator.language]) {
		const lang = asLanguage(tag.slice(0, 2).toLowerCase());
		if (lang) return lang;
	}
	return "en";
}

/** Which device a path belongs to: `/screen` is the Screen, everything else a phone (Landing, Join). */
export function deviceFor(pathname: string): Device {
	return pathname === "/screen" ? "screen" : "phone";
}

/** Language to show for `device`: the stored one, else English on the Screen and the browser's on a phone. */
export function languageFor(device: Device): Language {
	return storedLanguage(device) ?? (device === "screen" ? "en" : browserLanguage());
}

i18n
	.use(ICU)
	.use(initReactI18next)
	.init({
		resources: { en: { translation: en }, sv: { translation: sv }, es: { translation: es } },
		lng: languageFor(deviceFor(location.pathname)),
		fallbackLng: "en",
		supportedLngs: [...LANGUAGES],
		interpolation: { escapeValue: false },
		returnNull: false,
	});

const setHtmlLang = (lng: string) => {
	document.documentElement.lang = HTML_LANG[asLanguage(lng) ?? "en"];
};
setHtmlLang(i18n.language);
i18n.on("languageChanged", setHtmlLang);

/** Show `lng` now (without storing it), e.g. when the route switches between Screen and phone. */
export function showLanguage(lng: Language): void {
	if (i18n.language !== lng) void i18n.changeLanguage(lng);
}

/** Current Language, plus `choose` to switch it and remember it for `device`. */
export function useLanguage(device: Device): { language: Language; choose: (lng: Language) => void } {
	const { i18n: instance } = useTranslation();
	const language = asLanguage(instance.language) ?? "en";
	const choose = (lng: Language) => {
		try {
			localStorage.setItem(KEY[device], lng);
		} catch {
			// storage blocked: the choice lasts until reload
		}
		showLanguage(lng);
	};
	return { language, choose };
}

/** Label of a Word in the current Language (falls back to the id). Re-renders on a Language change. */
export function useWordLabel(): (id: string) => string {
	const { i18n: instance } = useTranslation();
	const lng = asLanguage(instance.language) ?? "en";
	return (id) => getWord(id)?.label[lng] ?? id;
}

export default i18n;
