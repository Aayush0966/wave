import PusherClient from "pusher-js/react-native";
import { authHeaders } from "./auth-client";
import { env } from "./env";

export const pusherClient = new PusherClient(env.pusherKey, {
	cluster: env.pusherCluster,
	channelAuthorization: {
		endpoint: `${env.serverUrl}/api/pusher/auth`,
		transport: "ajax",
		headersProvider: authHeaders,
	},
});
