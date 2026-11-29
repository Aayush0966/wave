import { QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { createTRPCReact } from "@trpc/react-query";
import type { AppRouter } from "@wave/api/routers/_app";
import { useState } from "react";
import { authHeaders } from "./auth-client";
import { env } from "./env";
import { queryClient } from "./query-client";

export const trpc = createTRPCReact<AppRouter>();

export function TRPCProvider(
	props: Readonly<{
		children: React.ReactNode;
	}>,
) {
	const [trpcClient] = useState(() =>
		trpc.createClient({
			links: [
				httpBatchLink({
					url: `${env.serverUrl}/api/trpc`,
					headers: authHeaders,
					fetch(url, options) {
						// The session travels in the Cookie header; native cookie jars must not add a stale one.
						return fetch(url, { ...options, credentials: "omit" });
					},
				}),
			],
		}),
	);

	return (
		<trpc.Provider client={trpcClient} queryClient={queryClient}>
			<QueryClientProvider client={queryClient}>
				{props.children}
			</QueryClientProvider>
		</trpc.Provider>
	);
}
