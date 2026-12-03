import { QueryClientProvider } from "@tanstack/react-query";
import { createTRPCReact } from "@trpc/react-query";
import type { AppRouter } from "@wave/api/routers/_app";
import { apiClient } from "./api-client";
import { queryClient } from "./query-client";

export const trpc = createTRPCReact<AppRouter>();

export function TRPCProvider(
	props: Readonly<{
		children: React.ReactNode;
	}>,
) {
	return (
		<trpc.Provider client={apiClient} queryClient={queryClient}>
			<QueryClientProvider client={queryClient}>
				{props.children}
			</QueryClientProvider>
		</trpc.Provider>
	);
}
