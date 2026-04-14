import {
	createTRPCClient,
	httpBatchLink,
	httpLink,
	splitLink,
} from "@trpc/client";
import type { AppRouter } from "@wave/api/routers/_app";
import { authHeaders } from "./auth-client";
import { env } from "./env";
import { logLink } from "./trpc-log-link";

const transport = {
	url: `${env.serverUrl}/api/trpc`,
	fetch: (url: RequestInfo | URL, options?: RequestInit) =>
		fetch(url, { ...options, credentials: "omit" }),
};
const authenticated = { ...transport, headers: authHeaders };
export const apiClient = createTRPCClient<AppRouter>({
	links: [
		logLink<AppRouter>(),
		splitLink({
			// A slow typing broadcast in the same batch would hold the send acknowledgement.
			condition: (operation) => operation.path === "message.createMessage",
			true: httpLink(authenticated),
			false: httpBatchLink(authenticated),
		}),
	],
});

// The OS can deliver a location fix while the session cookie is locked.
export const locationUploader = createTRPCClient<AppRouter>({
	links: [logLink<AppRouter>(), httpLink(transport)],
});
