/**
 * Copy `text` to the clipboard. Uses the Clipboard API on secure pages (https, localhost); on plain http (the dev
 * server on the LAN IP) it isn't there, so falls back to a hidden textarea and `execCommand("copy")`.
 * Resolves true if the copy went through.
 */
export async function copyText(text: string): Promise<boolean> {
	if (navigator.clipboard && window.isSecureContext) {
		try {
			await navigator.clipboard.writeText(text);
			return true;
		} catch {
			// permission denied: try the fallback
		}
	}
	const area = document.createElement("textarea");
	area.value = text;
	area.setAttribute("readonly", "");
	area.style.position = "fixed";
	area.style.opacity = "0";
	document.body.appendChild(area);
	area.select();
	try {
		return document.execCommand("copy");
	} catch {
		return false;
	} finally {
		area.remove();
	}
}
