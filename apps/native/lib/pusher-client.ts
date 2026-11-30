import PusherClientModule from "pusher-js/react-native";
import { authHeaders } from "./auth-client";
import { env } from "./env";

type PusherModule = typeof PusherClientModule & {
	Pusher?: typeof PusherClientModule;
	default?: typeof PusherClientModule;
};

// pusher-js's react-native bundle exports `{ Pusher }` under CommonJS instead of the constructor directly.
const pusherModule = PusherClientModule as PusherModule;
const PusherClient =
	pusherModule.Pusher ?? pusherModule.default ?? pusherModule;

export const pusherClient = new PusherClient(env.pusherKey, {
	cluster: env.pusherCluster,
	channelAuthorization: {
		endpoint: `${env.serverUrl}/api/pusher/auth`,
		transport: "ajax",
		headersProvider: authHeaders,
	},
});
