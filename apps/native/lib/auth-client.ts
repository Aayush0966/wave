import { expoClient } from "@better-auth/expo/client";
import { usernameClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { env } from "./env";

export const authClient = createAuthClient({
	baseURL: env.serverUrl,
	plugins: [
		expoClient({
			scheme: "mybettertapp",
			storagePrefix: "wave",
			storage: SecureStore,
		}),
		usernameClient(),
	],
});

/** Headers that authenticate a request outside the auth client (tRPC, uploads, media, realtime). */
export function authHeaders(): Record<string, string> {
	const cookie = authClient.getCookie();
	return cookie ? { Cookie: cookie } : {};
}
