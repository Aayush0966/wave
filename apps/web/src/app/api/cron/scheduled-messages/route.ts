import { timingSafeEqual } from "node:crypto";
import { createContext } from "@wave/api";
import { sweepDirectVideos } from "@wave/api/direct-video";
import { sweepLocationHistory } from "@wave/api/location-history";
import {
	releaseDueMessages,
	runAnnouncements,
} from "@wave/api/scheduled-messages";
import { after } from "next/server";

/** Rejects callers without the shared secret, comparing in constant time. */
function authorized(request: Request) {
	const secret = process.env.CRON_SECRET;
	if (!secret) return false;
	const given = Buffer.from(request.headers.get("authorization") ?? "");
	const expected = Buffer.from(`Bearer ${secret}`);
	return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Delivers every scheduled message whose time has come.
 * Opening the app also delivers them, so this only matters when nobody has Wave open.
 * Call it every few minutes with `Authorization: Bearer $CRON_SECRET`.
 */
async function release(request: Request) {
	if (!authorized(request)) return new Response(null, { status: 401 });
	const ctx = await createContext();
	after(() =>
		Promise.allSettled([sweepDirectVideos(), sweepLocationHistory()]),
	);
	let released = 0;
	// Work through a backlog in batches of 50, within the function's time limit.
	for (let round = 0; round < 10; round++) {
		const announcements = await releaseDueMessages(ctx, {});
		if (!announcements.length) break;
		released += announcements.length;
		await runAnnouncements(announcements);
	}
	return Response.json({ released });
}

export const GET = release;
export const POST = release;
