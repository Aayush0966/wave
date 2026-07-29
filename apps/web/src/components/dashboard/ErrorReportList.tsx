"use client";

import { useState } from "react";

type LogEntry = {
	ts?: number;
	level?: string;
	tag?: string;
	message?: string;
	details?: string;
};

type ErrorReport = {
	id: string;
	summary: string;
	user?: { name: string | null; username: string | null } | null;
	appVersion: string | null;
	versionCode: number | null;
	entryCount: number;
	receivedAt: Date | string;
	entries: unknown;
};

/** UTC timestamp, so the time shown never depends on the server timezone. */
function formatTime(date: Date): string {
	return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

function formatEntryTime(ts: number): string {
	return new Date(ts).toISOString().slice(11, 19);
}

function asEntries(value: unknown): LogEntry[] {
	if (!Array.isArray(value)) return [];
	return value.filter(
		(entry): entry is LogEntry =>
			!!entry && typeof entry === "object" && "message" in entry,
	);
}

const levelTone: Record<string, string> = {
	error: "text-red-600 dark:text-red-400",
	warn: "text-amber-600 dark:text-amber-400",
	info: "text-gray-500 dark:text-text-secondary",
};

/**
 * Recent error reports. Each report expands to show the log entries it
 * carries, so the dashboard is actually useful for checking what went
 * wrong instead of only showing a count and a summary.
 */
export default function ErrorReportList({
	reports,
}: {
	reports: ErrorReport[];
}) {
	const [openId, setOpenId] = useState<string | null>(null);
	if (reports.length === 0) {
		return (
			<div className="rounded-xl border border-gray-200 px-5 py-10 text-center dark:border-gray-700">
				<p className="text-gray-500 text-sm dark:text-text-secondary">
					No error reports yet.
				</p>
			</div>
		);
	}
	return (
		<ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
			{reports.map((report) => {
				const open = openId === report.id;
				const entries = asEntries(report.entries);
				return (
					<li key={report.id} className="px-2 py-3">
						<button
							type="button"
							onClick={() => setOpenId(open ? null : report.id)}
							className="block w-full text-left"
							aria-expanded={open}
						>
							<span className="block truncate font-medium text-sm">
								{report.summary}
							</span>
							<span className="mt-1 block truncate text-gray-500 text-xs dark:text-text-secondary">
								{report.user?.name || report.user?.username || "Signed out"}
								{report.appVersion
									? ` · ${report.appVersion}${report.versionCode ? ` (${report.versionCode})` : ""}`
									: ""}
								{` · ${report.entryCount} log entries · ${formatTime(new Date(report.receivedAt))}`}
							</span>
						</button>
						{open && (
							<div className="mt-3 max-h-96 overflow-y-auto rounded-lg bg-gray-50 p-3 font-mono text-xs dark:bg-gray-800/50">
								{entries.length === 0 ? (
									<p className="text-gray-500">
										No log entries in this report.
									</p>
								) : (
									entries.map((entry, i) => (
										<p
											key={i}
											className="whitespace-pre-wrap break-words py-0.5"
										>
											<span className="text-gray-400">
												{typeof entry.ts === "number"
													? formatEntryTime(entry.ts)
													: ""}
											</span>{" "}
											<span
												className={
													levelTone[entry.level ?? "info"] ?? levelTone.info
												}
											>
												{(entry.level ?? "info").toUpperCase()}
											</span>{" "}
											<span className="text-gray-500">
												[{entry.tag ?? "app"}]
											</span>{" "}
											<span>{entry.message ?? ""}</span>
											{entry.details ? (
												<span className="block pl-4 text-gray-500">
													{entry.details}
												</span>
											) : null}
										</p>
									))
								)}
							</div>
						)}
					</li>
				);
			})}
		</ul>
	);
}
