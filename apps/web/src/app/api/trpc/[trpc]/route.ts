import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter, createContext } from "@wave/api";

import type { NextRequest } from "next/server";

function handler(req: NextRequest) {
	return fetchRequestHandler({
		endpoint: "/api/trpc",
		req,
		router: appRouter,
		createContext: () => createContext(req),
		onError({ path, error }) {
			if (error.code !== "INTERNAL_SERVER_ERROR") return;
			const cause = error.cause;
			const code = cause && "code" in cause ? cause.code : undefined;
			console.error("tRPC request failed", {
				path,
				code: error.code,
				databaseCode:
					typeof code === "string" && /^P[0-9]{4}$/.test(code)
						? code
						: undefined,
			});
		},
	});
}

export { handler as GET, handler as POST };
