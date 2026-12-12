import { sendUpdateNudges } from "@wave/api/update-nudges";
import { isTelemetryAdmin } from "@/lib/telemetry-admin";
import { getServerSession } from "@/lib/trpc-server";

/**
 * Lets a telemetry admin poke one behind device right now, instead of
 * waiting for the daily cron. Same 24-hour rule as the cron: a device
 * nudged recently is skipped, never spammed.
 */
export async function POST(request: Request) {
	const session = await getServerSession();
	if (!isTelemetryAdmin(session?.user?.email)) {
		return Response.json({ error: "Not allowed." }, { status: 403 });
	}
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON." }, { status: 400 });
	}
	const token =
		body && typeof body === "object" && "token" in body
			? (body as { token?: unknown }).token
			: undefined;
	if (typeof token !== "string" || !token) {
		return Response.json(
			{ error: "A device token is required." },
			{ status: 400 },
		);
	}
	const result = await sendUpdateNudges({ onlyToken: token });
	return Response.json({
		nudged: result.nudged.length > 0,
		skipped: result.skipped,
		failed: result.failed,
	});
}
