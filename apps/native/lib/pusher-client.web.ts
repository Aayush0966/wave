import PusherClient from "pusher-js";
import { authHeaders } from "./auth-client";
import { env } from "./env";

// The React Native build of pusher-js depends on native networking; browsers use the standard one.
export const pusherClient = new PusherClient(env.pusherKey, {
	cluster: env.pusherCluster,
	channelAuthorization: {
		endpoint: `${env.serverUrl}/api/pusher/auth`,
		transport: "ajax",
		headersProvider: authHeaders,
	},
});
