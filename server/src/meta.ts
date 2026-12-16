/**
 * Link-preview tags for `index.html`. Chat apps and social sites read `<title>`, `description`, `og:*` and `twitter:*`
 * without running JS, so the server fills them in per request:
 * - every absolute URL (`og:image`, `og:url`) gets this request's origin instead of the production one in the file;
 * - a Join link (`/join/ABCD`) gets its own title and description naming the Room. Anything else keeps the defaults.
 * English only: a crawler has no Language.
 */

/** Production origin, as written in `client/index.html`. */
export const PRODUCTION_ORIGIN = "https://xmas.hagerf.se";
/** Default title and description, exactly as in `client/index.html` (a test keeps them in step). */
export const DEFAULT_TITLE = "Pic-ho-ho-nary · Can Santa guess your drawing?";
export const DEFAULT_DESCRIPTION =
	"A Christmas party drawing game: everyone draws the same word on their phone while Santa guesses live on the big screen.";
/** Description of a Join link preview. */
export const JOIN_DESCRIPTION = "You're invited! Draw on your phone and see if Santa can guess it.";

const JOIN_PATH = /^\/join\/([A-Za-z]{4})\/?$/;
const HOST = /^[A-Za-z0-9.-]+(:\d{1,5})?$/;

/** Title of a Join link preview for Room `code`. */
export function joinTitle(code: string): string {
	return `Join room ${code.toUpperCase()} · Pic-ho-ho-nary`;
}

/**
 * Origin to put in preview URLs: `publicOrigin` if set, else the request's own (Host header, and
 * `X-Forwarded-Proto` behind a proxy), else the production origin when the Host looks odd.
 */
export function requestOrigin(req: Request, publicOrigin?: string): string {
	if (publicOrigin) return publicOrigin.replace(/\/+$/, "");
	const url = new URL(req.url);
	const host = req.headers.get("host") ?? url.host;
	if (!HOST.test(host)) return PRODUCTION_ORIGIN;
	const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
	const proto = forwarded === "https" || forwarded === "http" ? forwarded : url.protocol.replace(":", "");
	return `${proto}://${host}`;
}

/** `index.html` with preview tags for `pathname`, URLs on `origin` (see module doc). */
export function withPreviewTags(html: string, pathname: string, origin: string): string {
	const code = pathname.match(JOIN_PATH)?.[1]?.toUpperCase();
	let out = html.replaceAll(`${PRODUCTION_ORIGIN}/`, `${origin}/`);
	out = out.replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${origin}${code ? `/join/${code}` : "/"}$2`);
	if (code) out = out.replaceAll(DEFAULT_TITLE, joinTitle(code)).replaceAll(DEFAULT_DESCRIPTION, JOIN_DESCRIPTION);
	return out;
}
