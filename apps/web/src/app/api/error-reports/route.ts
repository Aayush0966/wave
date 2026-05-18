import { prisma } from "@wave/db";

/**
 * Durable inbox for automatic error reports from the Wave native app.
 *
 * POST /api/error-reports accepts a batch of recent on-device log
 * entries sent by the app itself after a fatal/uncaught error, and stores
 * it as a ClientErrorReport row (unlike /api/client-logs, whose JSONL file
 * is ephemeral on Vercel). The app scrubs secrets out of entries before
 * sending; entries are truncated again here as a second guard.
 *
 * This endpoint is unauthenticated, like /api/client-logs. A user id is
 * recorded only when it already exists in the database.
 */
const MAX_ENTRIES_PER_REPORT = 100;
const MAX_ENTRY_TEXT = 2000;
const MAX_SUMMARY_LENGTH = 500;

type ClientLogEntry = {
	ts?: unknown;
	level?: unknown;
	tag?: unknown;
	message?: unknown;
	details?: unknown;
};

function cleanText(value: unknown): string | undefined {
	return typeof value === "string"
		? value.slice(0, MAX_ENTRY_TEXT)
		: undefined;
}

function cleanEntry(entry: ClientLogEntry) {
	const level = cleanText(entry.level);
	return {
		ts: typeof entry.ts === "number" ? entry.ts : Date.now(),
		level:
			level === "info" || level === "warn" || level === "error"
				? level
				: "info",
		tag: cleanText(entry.tag) ?? "app",
		message: cleanText(entry.message) ?? "",
		...(cleanText(entry.details)
			? { details: cleanText(entry.details) }
			: {}),
	};
}

export async function POST(request: Request) {
	let payload: unknown;
	try {
		payload = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON." }, { status: 400 });
	}
	const body = payload as {
		userId?: unknown;
		summary?: unknown;
		appVersion?: unknown;
		versionCode?: unknown;
		platform?: unknown;
		entries?: unknown;
	};
	if (
		!body ||
		typeof body.summary !== "string" ||
		body.summary.trim().length === 0 ||
		!Array.isArray(body.entries) ||
		body.entries.length === 0
	) {
		return Response.json(
			{ error: "An error summary and log entries are required." },
			{ status: 400 },
		);
	}
	if (body.entries.length > MAX_ENTRIES_PER_REPORT) {
		return Response.json(
			{ error: `Send at most ${MAX_ENTRIES_PER_REPORT} entries at once.` },
			{ status: 413 },
		);
	}
	const entries = (body.entries as ClientLogEntry[]).map(cleanEntry);
	let userId: string | null = null;
	if (typeof body.userId === "string" && body.userId.length > 0) {
		const user = await prisma.user.findUnique({
			where: { id: body.userId },
			select: { id: true },
		});
		userId = user?.id ?? null;
	}
	const versionCode =
		typeof body.versionCode === "number" &&
		Number.isSafeInteger(body.versionCode) &&
		body.versionCode > 0
			? body.versionCode
			: null;
	await prisma.clientErrorReport.create({
		data: {
			userId,
			summary: body.summary.slice(0, MAX_SUMMARY_LENGTH),
			appVersion:
				typeof body.appVersion === "string" ? body.appVersion : null,
			versionCode,
			platform: typeof body.platform === "string" ? body.platform : null,
			entryCount: entries.length,
			entries,
		},
	});
	return Response.json({ ok: true, received: entries.length });
}
