import { prisma } from "@wave/db";
import { z } from "zod";

/**
 * Version heartbeat inbox for the Wave native app.
 *
 * POST /api/client-version accepts the signed-in user’s current build
 * (sent once per launch, after the app has loaded) and upserts it into
 * the ClientVersion table, one row per user + platform, so the telemetry
 * dashboard can show who is on which build.
 *
 * This endpoint is unauthenticated, like /api/client-logs: the payload
 * is diagnostics only, and the user id must already exist in the database.
 */
const heartbeatSchema = z.object({
	userId: z.string().min(1).max(128),
	platform: z.string().min(1).max(32),
	appVersion: z.string().min(1).max(40),
	versionCode: z.number().int().positive(),
	runtimeVersion: z.string().max(40).optional(),
	updateId: z.string().max(64).optional(),
});

export async function POST(request: Request) {
	let payload: unknown;
	try {
		payload = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON." }, { status: 400 });
	}
	const parsed = heartbeatSchema.safeParse(payload);
	if (!parsed.success) {
		return Response.json({ error: "Invalid heartbeat." }, { status: 400 });
	}
	const data = parsed.data;
	const user = await prisma.user.findUnique({
		where: { id: data.userId },
		select: { id: true },
	});
	if (!user) {
		return Response.json({ error: "Unknown user." }, { status: 400 });
	}
	const now = new Date();
	// The heartbeat means this user's app is open: refresh last-seen on
	// their registered devices too, so the dashboard's device table stays
	// current even for devices whose push registration hasn't re-run yet.
	await prisma.pushDevice.updateMany({
		where: { session: { userId: data.userId } },
		data: { lastSeenAt: now },
	});
	await prisma.clientVersion.upsert({
		where: {
			userId_platform: { userId: data.userId, platform: data.platform },
		},
		create: {
			userId: data.userId,
			platform: data.platform,
			appVersion: data.appVersion,
			versionCode: data.versionCode,
			runtimeVersion: data.runtimeVersion ?? null,
			updateId: data.updateId ?? null,
			lastSeenAt: now,
		},
		update: {
			appVersion: data.appVersion,
			versionCode: data.versionCode,
			runtimeVersion: data.runtimeVersion ?? null,
			updateId: data.updateId ?? null,
			lastSeenAt: now,
		},
	});
	return Response.json({ ok: true });
}
