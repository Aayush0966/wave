import "server-only";

import { createHydrationHelpers } from "@trpc/react-query/rsc";
import { repos } from "@wave/api";
import { appRouter } from "@wave/api/routers/_app";
import { auth } from "@wave/auth";
import { headers } from "next/headers";
import { cache } from "react";
import { makeQueryClient } from "./query-client";

// IMPORTANT: Create a stable getter for the query client that
//            will return the same client during the same request.
export const getQueryClient = cache(makeQueryClient);

export const getServerSession = cache(async () =>
	auth.api.getSession({
		headers: await headers(),
	}),
);

// Create a server-side TRPC client with proper context
const createServerTrpc = async () => {
	const session = await getServerSession();
	const context = { session, repos };
	const caller = appRouter.createCaller(context);

	return caller;
};

// Export a cached version of the server TRPC client
export const trpc = cache(createServerTrpc);

// For hydration helpers, we need a caller without context for client-side hydration
const dummyContext = { session: null, repos };
const dummyCaller = appRouter.createCaller(dummyContext);

export const { HydrateClient } = createHydrationHelpers<typeof appRouter>(
	dummyCaller,
	getQueryClient,
);
