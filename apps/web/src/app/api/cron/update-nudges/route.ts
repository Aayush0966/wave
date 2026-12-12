import { timingSafeEqual } from "node:crypto";
import { sendUpdateNudges } from "@wave/api/update-nudges";

/** Rejects callers without the shared secret, comparing in constant time. */
function authorized(request: Request) {
	const secret = process.env.CRON_SECRET;
	if (!secret) return false;
	const given = Buffer.from(request.headers.get("authorization") ?? "");
	const expected = Buffer.from(`Bearer ${secret}`);
	return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Nudges every registered device that is behind the latest published build.
 * Runs once a day from Vercel Cron (see vercel.json). Devices are only
 * nudged once per day at most; the per-device check lives in
 * sendUpdateNudges, so calling this by hand is safe too.
 */
async function run(request: Request) {
	if (!authorized(request)) return new Response(null, { status: 401 });
	const result = await sendUpdateNudges();
	return Response.json({
		nudged: result.nudged.length,
		skipped: result.skipped.length,
		failed: result.failed,
	});
}

export const GET = run;
export const POST = run;
