export type IceServer = {
	urls: string | string[];
	username?: string;
	credential?: string;
};

const stun: IceServer = {
	urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"],
};

/**
 * STUN alone can't connect two phones on mobile data (carrier NAT), so calls need a TURN
 * relay. Configure one of:
 * - Cloudflare Realtime TURN: CLOUDFLARE_TURN_KEY_ID + CLOUDFLARE_TURN_API_TOKEN
 *   (short-lived credentials are minted per call), or
 * - any TURN server (e.g. coturn, Metered): TURN_URLS (comma separated),
 *   TURN_USERNAME, TURN_CREDENTIAL.
 */
export async function callIceServers(): Promise<{
	iceServers: IceServer[];
	relay: boolean;
}> {
	const keyId = process.env.CLOUDFLARE_TURN_KEY_ID;
	const token = process.env.CLOUDFLARE_TURN_API_TOKEN;
	if (keyId && token) {
		try {
			const response = await fetch(
				`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ ttl: 4 * 60 * 60 }),
					signal: AbortSignal.timeout(5000),
				},
			);
			if (response.ok) {
				const body = (await response.json()) as {
					iceServers?: IceServer | IceServer[];
				};
				const servers = [body.iceServers ?? []].flat();
				if (servers.length) return { iceServers: servers, relay: true };
			}
			console.error("Cloudflare TURN credentials failed", response.status);
		} catch (error) {
			console.error(
				"Cloudflare TURN credentials failed",
				error instanceof Error ? error.message : error,
			);
		}
	}
	const urls = process.env.TURN_URLS?.split(",")
		.map((url) => url.trim())
		.filter(Boolean);
	if (urls?.length)
		return {
			iceServers: [
				stun,
				{
					urls,
					username: process.env.TURN_USERNAME,
					credential: process.env.TURN_CREDENTIAL,
				},
			],
			relay: true,
		};
	return { iceServers: [stun], relay: false };
}
