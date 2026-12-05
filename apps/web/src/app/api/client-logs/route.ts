import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Diagnostic log inbox for the Wave native app.
 *
 * POST /api/client-logs accepts a batch of on-device log entries and appends it
 * as one JSON line to client-logs.jsonl.
 * GET /api/client-logs lists recent batches, newest first
 * (?limit=20 by default, max 100; add ?entries=true to include entries).
 *
 * Where the file lands:
 * - Local dev: <repo>/apps/web/.data/logs/client-logs.jsonl. The repo
 *   .gitignore already ignores any `logs` path, so uploads are never
 *   committed.
 * - Vercel: /tmp/wave-logs/client-logs.jsonl. Vercel's filesystem is
 *   ephemeral, so treat this as a short-lived diagnostic inbox, not
 *   permanent storage.
 *
 * This endpoint is unauthenticated, like /api/gifs. The client never logs
 * auth tokens or secrets, so batches contain only diagnostics.
 */
const MAX_ENTRIES_PER_UPLOAD = 1000;
const MAX_ENTRY_TEXT = 2000;

function logsDirectory() {
	return process.env.VERCEL
		? "/tmp/wave-logs"
		: path.join(process.cwd(), ".data", "logs");
}

function logsFile() {
	return path.join(logsDirectory(), "client-logs.jsonl");
}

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
		device?: unknown;
		sentAt?: unknown;
		entries?: unknown;
	};
	if (!body || !Array.isArray(body.entries) || body.entries.length === 0) {
		return Response.json(
			{ error: "No log entries to store." },
			{ status: 400 },
		);
	}
	if (body.entries.length > MAX_ENTRIES_PER_UPLOAD) {
		return Response.json(
			{ error: `Send at most ${MAX_ENTRIES_PER_UPLOAD} entries at once.` },
			{ status: 413 },
		);
	}
	const batch = {
		receivedAt: new Date().toISOString(),
		device:
			body.device && typeof body.device === "object" ? body.device : null,
		sentAt: typeof body.sentAt === "string" ? body.sentAt : null,
		entryCount: body.entries.length,
		entries: (body.entries as ClientLogEntry[]).map(cleanEntry),
	};
	try {
		await fs.mkdir(logsDirectory(), { recursive: true });
		await fs.appendFile(logsFile(), `${JSON.stringify(batch)}\n`, "utf8");
	} catch {
		return Response.json(
			{ error: "Could not store the logs." },
			{ status: 500 },
		);
	}
	return Response.json({ ok: true, received: batch.entryCount });
}

export async function GET(request: Request) {
	const params = new URL(request.url).searchParams;
	const limit = Math.min(
		Math.max(Number(params.get("limit") || 20), 1),
		100,
	);
	const includeEntries = params.get("entries") === "true";
	let raw = "";
	try {
		raw = await fs.readFile(logsFile(), "utf8");
	} catch {
		return Response.json({ batches: [] });
	}
	const batches = raw
		.split("\n")
		.filter(Boolean)
		.map((line) => {
			try {
				return JSON.parse(line) as {
					receivedAt?: string;
					device?: unknown;
					sentAt?: string | null;
					entryCount?: number;
					entries?: unknown;
				};
			} catch {
				return null;
			}
		})
		.filter((batch): batch is NonNullable<typeof batch> => batch !== null)
		.reverse()
		.slice(0, limit)
		.map((batch) => ({
			receivedAt: batch.receivedAt ?? null,
			device: batch.device ?? null,
			sentAt: batch.sentAt ?? null,
			entryCount: batch.entryCount ?? 0,
			...(includeEntries ? { entries: batch.entries ?? [] } : {}),
		}));
	return Response.json({ batches });
}
