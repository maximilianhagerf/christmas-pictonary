declare const __LAN_IP__: string;

/**
 * Origin for links a phone opens (the join QR). In dev on localhost, swap in the machine's LAN IP
 * so a scanned code reaches this computer instead of the phone's own localhost.
 */
export function shareOrigin(): string {
	const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
	if (!local || !__LAN_IP__) return location.origin;
	return `${location.protocol}//${__LAN_IP__}${location.port ? `:${location.port}` : ""}`;
}
