const serverUrl = process.env.EXPO_PUBLIC_SERVER_URL?.replace(/\/$/, "");
const pusherKey = process.env.EXPO_PUBLIC_PUSHER_KEY;
const pusherCluster = process.env.EXPO_PUBLIC_PUSHER_CLUSTER;
// GIF picker key (optional). Get a free key at developers.giphy.com
// (create an app, no payment) and set EXPO_PUBLIC_GIPHY_API_KEY in
// apps/native/.env. Note: Giphy's old shared public beta key is retired
// (returns 403), so a personal free key is required for GIF search.
const giphyKey = process.env.EXPO_PUBLIC_GIPHY_API_KEY?.trim() || undefined;

if (!serverUrl || !pusherKey || !pusherCluster) {
	throw new Error(
		"Set EXPO_PUBLIC_SERVER_URL, EXPO_PUBLIC_PUSHER_KEY, and EXPO_PUBLIC_PUSHER_CLUSTER in apps/native/.env",
	);
}

export const env = { serverUrl, pusherKey, pusherCluster, giphyKey };
