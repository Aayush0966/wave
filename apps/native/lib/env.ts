const serverUrl = process.env.EXPO_PUBLIC_SERVER_URL?.replace(/\/$/, "");
const pusherKey = process.env.EXPO_PUBLIC_PUSHER_KEY;
const pusherCluster = process.env.EXPO_PUBLIC_PUSHER_CLUSTER;

if (!serverUrl || !pusherKey || !pusherCluster) {
	throw new Error(
		"Set EXPO_PUBLIC_SERVER_URL, EXPO_PUBLIC_PUSHER_KEY, and EXPO_PUBLIC_PUSHER_CLUSTER in apps/native/.env",
	);
}

export const env = { serverUrl, pusherKey, pusherCluster };
