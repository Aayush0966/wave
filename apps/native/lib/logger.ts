import { create } from "@wave/state";
import { storage } from "./storage";

export type LogLevel = "info" | "warn" | "error";

export type LogEntry = {
	id: number;
	ts: number;
	level: LogLevel;
	tag: string;
	message: string;
	details?: string;
};

/** On-device ring buffer size; older entries are dropped first. */
export const MAX_LOG_ENTRIES = 3000;
const STORAGE_KEY = "wave:logs:v1";
const LAST_SENT_KEY = "wave:logs-last-sent-at:v1";
const PENDING_ERROR_REPORT_KEY = "wave:pending-error-report:v1";
const MAX_MESSAGE_LENGTH = 500;
const MAX_DETAILS_LENGTH = 2000;
const SAVE_DEBOUNCE_MS = 750;

type LogStore = {
	entries: LogEntry[];
	loaded: boolean;
	add: (entry: LogEntry) => void;
	setEntries: (entries: LogEntry[]) => void;
	clear: () => void;
};

export const useLogStore = create<LogStore>()((set) => ({
	entries: [],
	loaded: false,
	add: (entry) =>
		set((state) => ({
			entries: [...state.entries, entry].slice(-MAX_LOG_ENTRIES),
		})),
	setEntries: (entries) =>
		set({ entries: entries.slice(-MAX_LOG_ENTRIES), loaded: true }),
	clear: () => set({ entries: [] }),
}));

// Ids are wall-clock based so entries written by an earlier run never
// collide with entries from this run.
let nextId = Date.now();
let initialized = false;
let insideLog = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave() {
	if (saveTimer) return;
	saveTimer = setTimeout(() => {
		saveTimer = null;
		void saveLogs();
	}, SAVE_DEBOUNCE_MS);
}

export async function saveLogs() {
	// Never overwrite the stored history before it has been loaded and merged.
	if (!useLogStore.getState().loaded) return;
	const entries = useLogStore.getState().entries;
	await storage.set(STORAGE_KEY, JSON.stringify(entries));
}

export async function clearLogs() {
	if (saveTimer) {
		clearTimeout(saveTimer);
		saveTimer = null;
	}
	useLogStore.getState().clear();
	await storage.remove(STORAGE_KEY);
}

/** When logs were last sent to the server (manual or automatic), if ever. */
export async function getLastLogsSentAt(): Promise<number | null> {
	const raw = await storage.get(LAST_SENT_KEY);
	const value = raw ? Number(raw) : Number.NaN;
	return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export async function recordLogsSentAt(): Promise<void> {
	await storage.set(LAST_SENT_KEY, String(Date.now()));
}

/**
 * An error report waiting to be sent automatically (queued by the global
 * error handler). The deferred sync runner picks it up after the app has
 * loaded; a failed send stays queued for the next window.
 */
export type PendingErrorReport = {
	summary: string;
	queuedAt: number;
};

export async function queueAutoErrorReport(summary: string): Promise<void> {
	await storage.set(
		PENDING_ERROR_REPORT_KEY,
		JSON.stringify({
			summary: summary.slice(0, 200),
			queuedAt: Date.now(),
		} satisfies PendingErrorReport),
	);
}

export async function readPendingErrorReport(): Promise<PendingErrorReport | null> {
	const raw = await storage.get(PENDING_ERROR_REPORT_KEY);
	if (!raw) return null;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (
			parsed &&
			typeof parsed === "object" &&
			typeof (parsed as Partial<PendingErrorReport>).summary === "string" &&
			typeof (parsed as Partial<PendingErrorReport>).queuedAt === "number"
		) {
			return parsed as PendingErrorReport;
		}
	} catch {
		// A corrupt flag is dropped below.
	}
	await storage.remove(PENDING_ERROR_REPORT_KEY);
	return null;
}

export async function clearPendingErrorReport(): Promise<void> {
	await storage.remove(PENDING_ERROR_REPORT_KEY);
}

export function log(
	level: LogLevel,
	tag: string,
	message: string,
	details?: string,
) {
	if (insideLog) return;
	insideLog = true;
	try {
		useLogStore.getState().add({
			id: nextId++,
			ts: Date.now(),
			level,
			tag,
			message: message.slice(0, MAX_MESSAGE_LENGTH),
			...(details ? { details: details.slice(0, MAX_DETAILS_LENGTH) } : {}),
		});
		scheduleSave();
	} catch {
		// Logging must never crash the app.
	} finally {
		insideLog = false;
	}
}

export const logInfo = (tag: string, message: string, details?: string) =>
	log("info", tag, message, details);
export const logWarn = (tag: string, message: string, details?: string) =>
	log("warn", tag, message, details);
export const logError = (tag: string, message: string, details?: string) =>
	log("error", tag, message, details);

/**
 * Secrets are never logged on purpose (see the /api/client-logs docs),
 * but a token can still slip into a log line through an error message or
 * a URL, so every upload scrubs entries first. This is defense in depth:
 * call sites must still never pass message text or credentials to the
 * logger.
 */
const SECRET_PATTERNS: Array<[RegExp, string]> = [
	// Authorization headers and bearer/basic tokens.
	[/(Bearer|Basic)\s+[A-Za-z0-9\-._~+/=]{8,}/gi, "$1 [redacted]"],
	// Key=value secrets, quoted or bare, in text, JSON, or query strings.
	// A bare value runs to the next whitespace (a trailing &query or comma
	// is redacted with it, which is fine for a diagnostic log line).
	[
		/((?:authorization|cookie|api[_-]?key|apikey|password|passwd|secret|access[_-]?token|refresh[_-]?token|id[_-]?token|session[_-]?token|auth[_-]?token|token))\s*[:=]\s*("[^"]*"|'[^']*'|\S+)/gi,
		"$1=[redacted]",
	],
	// JSON Web Tokens.
	[
		/\beyJ[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_.]{10,}\.[A-Za-z0-9\-_.]{10,}/g,
		"[redacted-jwt]",
	],
	// Well-known provider token prefixes.
	[
		/\b(sk-[A-Za-z0-9]{8,}|ghp_[A-Za-z0-9]{8,}|xox[baprs]-[A-Za-z0-9-]{8,})\b/g,
		"[redacted]",
	],
];

export function scrubLogText(text: string): string {
	let out = text;
	for (const [pattern, replacement] of SECRET_PATTERNS) {
		out = out.replace(pattern, replacement);
	}
	return out;
}

export function scrubEntry(entry: LogEntry): LogEntry {
	return {
		...entry,
		message: scrubLogText(entry.message),
		...(entry.details ? { details: scrubLogText(entry.details) } : {}),
	};
}

export function scrubEntries(entries: LogEntry[]): LogEntry[] {
	return entries.map(scrubEntry);
}

function safeText(value: unknown): string {
	if (typeof value === "string") return value;
	if (value instanceof Error) return `${value.name}: ${value.message}`;
	try {
		const seen = new WeakSet<object>();
		const text = JSON.stringify(value, (_key, item: unknown) => {
			if (item instanceof Error)
				return { name: item.name, message: item.message };
			if (item && typeof item === "object") {
				if (seen.has(item)) return "[circular]";
				seen.add(item);
			}
			return item;
		});
		return text ?? String(value);
	} catch {
		return String(value);
	}
}

/**
 * Readable text for anything thrown or emitted as an error: Error objects, tRPC errors,
 * and plain objects like Pusher’s `{ type, error: { data: { code, message } } }`, which
 * would otherwise log as "[object Object]".
 */
export function describeError(value: unknown): string {
	if (value instanceof Error) {
		const code = (value as { data?: { code?: string } }).data?.code;
		return code ? `${value.message} (${code})` : value.message;
	}
	return safeText(value);
}

function errorText(error: unknown): string {
	if (!(error instanceof Error)) return safeText(error);
	const stackLines = error.stack?.split("\n").slice(0, 3).join("\n") ?? "";
	return stackLines ? `${error.message}\n${stackLines}` : error.message;
}

/** First line of an error message, for the automatic error-report summary. */
function summaryText(error: unknown): string {
	const message = error instanceof Error ? error.message : safeText(error);
	return message.split("\n")[0]?.slice(0, 200) ?? "Unknown error";
}

type ConsoleMethod = "log" | "info" | "warn" | "error" | "debug";
let consolePatched = false;

function installConsolePatch() {
	if (consolePatched) return;
	consolePatched = true;
	const methods: { method: ConsoleMethod; level: LogLevel }[] = [
		{ method: "log", level: "info" },
		{ method: "info", level: "info" },
		{ method: "debug", level: "info" },
		{ method: "warn", level: "warn" },
		{ method: "error", level: "error" },
	];
	for (const { method, level } of methods) {
		const original = console[method].bind(console);
		console[method] = (...args: unknown[]) => {
			original(...args);
			try {
				log(level, "console", args.map(safeText).join(" "));
			} catch {
				// Logging must never crash the app.
			}
		};
	}
}

type GlobalErrorHandler = (error: unknown, isFatal?: boolean) => void;
type ErrorUtilsLike = {
	getGlobalHandler: () => GlobalErrorHandler;
	setGlobalHandler: (handler: GlobalErrorHandler) => void;
};
let errorHandlerInstalled = false;

/** Promises that reject with nobody catching them would otherwise vanish silently. */
function installRejectionTracker() {
	try {
		const hermes = (
			globalThis as {
				HermesInternal?: {
					enablePromiseRejectionTracker?: (options: {
						allRejections: boolean;
						onUnhandled: (id: number, error: unknown) => void;
					}) => void;
				};
			}
		).HermesInternal;
		hermes?.enablePromiseRejectionTracker?.({
			allRejections: true,
			onUnhandled: (_id, error) => {
				try {
					logError("app", "Unhandled promise rejection", errorText(error));
				} catch {
					// Never break the error path.
				}
			},
		});
	} catch {
		// Not running on Hermes.
	}
}

function installGlobalErrorHandler() {
	if (errorHandlerInstalled) return;
	errorHandlerInstalled = true;
	installRejectionTracker();
	try {
		const utils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
		if (!utils) return;
		const previous = utils.getGlobalHandler();
		utils.setGlobalHandler((error, isFatal) => {
			try {
				const label = isFatal ? "Fatal JS error" : "Uncaught JS error";
				logError("app", label, errorText(error));
				// Queue an automatic error report. Sending happens later,
				// after the app has loaded, via the deferred sync runner —
				// never synchronously here, where the app may be dying.
				void queueAutoErrorReport(`${label}: ${summaryText(error)}`);
			} catch {
				// Never break the error path.
			}
			previous(error, isFatal);
		});
	} catch {
		// ErrorUtils is unavailable (e.g. web) — nothing to hook.
	}
}

/**
 * Starts the logger: installs the console patch and the uncaught-error
 * handler, loads the log history saved by earlier runs, and records a
 * startup entry with the build/update info that matters when an update
 * check fails. Safe to call more than once; only the first call runs.
 * Call it from the root layout’s module scope so startup is captured
 * from the very first app code.
 */
export async function initLogger() {
	if (initialized) return;
	initialized = true;
	installConsolePatch();
	installGlobalErrorHandler();
	const raw = await storage.get(STORAGE_KEY);
	if (raw) {
		try {
			const parsed: unknown = JSON.parse(raw);
			if (Array.isArray(parsed)) {
				const stored = (parsed as LogEntry[]).filter(
					(entry) =>
						entry &&
						typeof entry.id === "number" &&
						typeof entry.ts === "number" &&
						typeof entry.message === "string",
				);
				const current = useLogStore.getState().entries;
				useLogStore.getState().setEntries([...stored, ...current]);
				if (stored.length > 0) {
					nextId = Math.max(nextId, ...stored.map((entry) => entry.id)) + 1;
				}
				await saveLogs();
			} else {
				useLogStore.setState({ loaded: true });
			}
		} catch {
			useLogStore.setState({ loaded: true });
		}
	} else {
		useLogStore.setState({ loaded: true });
	}
	try {
		const Constants = (await import("expo-constants")).default;
		const Updates = await import("expo-updates");
		const Application = await import("expo-application");
		logInfo(
			"app",
			"Wave started",
			`version ${Constants.expoConfig?.version ?? "?"} (build ${Application.nativeBuildVersion ?? "?"}), runtime ${String(Updates.runtimeVersion ?? "?")}, channel ${Updates.channel ?? "?"}, updates ${Updates.isEnabled ? "enabled" : "disabled"}, embedded launch ${Updates.isEmbeddedLaunch ? "yes" : "no"}, update ${Updates.updateId ? Updates.updateId.slice(0, 8) : "none"}`,
		);
	} catch {
		logInfo("app", "Wave started");
	}
}

// Install the console patch as soon as this module is imported, so logs
// from the earliest app code are captured; initLogger() loads history.
installConsolePatch();

export type UploadResult = { ok: boolean; message: string };

async function getDeviceInfo() {
	try {
		const Constants = (await import("expo-constants")).default;
		const Application = await import("expo-application");
		return {
			appVersion: Constants.expoConfig?.version ?? null,
			buildVersion: Application.nativeBuildVersion ?? null,
			platform: Constants.platform ?? null,
		};
	} catch {
		return {};
	}
}

/**
 * Uploads the current on-device logs to POST /api/error-reports on the
 * server, so a manual upload shows up as an error report on the telemetry
 * dashboard (the old /api/client-logs file is ephemeral on Vercel and
 * never appears there). The endpoint takes at most 100 entries, so only
 * the most recent 100 are sent. The summary marks it as a manual upload
 * so it is not confused with an automatic crash report.
 */
export async function uploadLogs(userId: string | null): Promise<UploadResult> {
	const entries = scrubEntries(useLogStore.getState().entries).slice(-100);
	if (entries.length === 0) {
		return { ok: false, message: "No log entries to send." };
	}
	let serverUrl = "";
	try {
		serverUrl = (await import("./env")).env.serverUrl;
	} catch {
		return {
			ok: false,
			message: "Server URL is not configured in this build.",
		};
	}
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 15_000);
	try {
		const device = await getDeviceInfo();
		const versionCode =
			device.buildVersion && /^\d+$/.test(device.buildVersion)
				? Number(device.buildVersion)
				: null;
		const response = await fetch(`${serverUrl}/api/error-reports`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				...(userId ? { userId } : {}),
				summary: "Manual log upload",
				...(device.appVersion ? { appVersion: device.appVersion } : {}),
				...(versionCode ? { versionCode } : {}),
				...(device.platform ? { platform: device.platform } : {}),
				entries,
			}),
			signal: controller.signal,
		});
		if (!response.ok)
			return { ok: false, message: `Server answered ${response.status}.` };
		await recordLogsSentAt();
		return {
			ok: true,
			message: `Sent ${entries.length} log entries to the server.`,
		};
	} catch (error) {
		return {
			ok: false,
			message:
				error instanceof Error ? error.message : "Could not reach the server.",
		};
	} finally {
		clearTimeout(timeout);
	}
}

/** Plain-text form of the logs, for copy/export. Oldest first. */
export function formatLogsText(entries: LogEntry[]): string {
	return entries
		.map((entry) => {
			const time = new Date(entry.ts)
				.toISOString()
				.replace("T", " ")
				.replace("Z", "");
			const line = `[${time}] ${entry.level.toUpperCase()} [${entry.tag}] ${entry.message}`;
			return entry.details ? `${line} | ${entry.details}` : line;
		})
		.join("\n");
}
