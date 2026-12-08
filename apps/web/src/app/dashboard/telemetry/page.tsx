import { redirect } from "next/navigation";
import PageContent from "@/components/dashboard/PageContent";
import { getServerSession } from "@/lib/trpc-server";
import { prisma } from "@wave/db";

/**
 * Telemetry dashboard: which build every user is on, and recent app
 * errors. Only visible to the admin emails in TELEMETRY_ADMIN_EMAILS
 * (comma-separated). Fails closed: without that env var, nobody sees it.
 */
function isTelemetryAdmin(email: string | null | undefined): boolean {
	if (!email) return false;
	const allowlist = (process.env.TELEMETRY_ADMIN_EMAILS ?? "")
		.split(",")
		.map((entry) => entry.trim().toLowerCase())
		.filter(Boolean);
	return allowlist.includes(email.toLowerCase());
}

/** UTC timestamp, so the time shown never depends on the server timezone. */
function formatTime(date: Date): string {
	return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

export default async function TelemetryPage() {
	const session = await getServerSession();
	if (!isTelemetryAdmin(session?.user?.email)) {
		redirect("/dashboard/chat");
	}
	const [versions, manifest, reports, reportCount] = await Promise.all([
		prisma.clientVersion.findMany({
			include: {
				user: { select: { name: true, username: true, email: true } },
			},
			orderBy: { lastSeenAt: "desc" },
		}),
		prisma.updateManifest.findUnique({ where: { id: "latest" } }),
		prisma.clientErrorReport.findMany({
			include: {
				user: { select: { name: true, username: true } },
			},
			orderBy: { receivedAt: "desc" },
			take: 50,
		}),
		prisma.clientErrorReport.count(),
	]);
	const errorCounts = new Map<string, number>();
	for (const report of reports) {
		errorCounts.set(report.summary, (errorCounts.get(report.summary) ?? 0) + 1);
	}
	const topErrors = [...errorCounts.entries()]
		.sort((a, b) => b[1] - a[1])
		.slice(0, 5);
	return (
		<PageContent
			title="Telemetry"
			description="Which build everyone is on, and recent app errors."
		>
			<dl className="grid grid-cols-2 gap-3">
				<div className="rounded-xl border border-gray-200 p-5 dark:border-gray-700">
					<dt className="text-gray-500 text-xs dark:text-text-secondary">
						Latest build
					</dt>
					<dd className="mt-2 font-semibold text-3xl tabular-nums">
						{manifest
							? `1.0.2 (${manifest.versionCode})`
							: "Not published"}
					</dd>
					<dd className="mt-1 text-gray-500 text-xs dark:text-text-secondary">
						{manifest
							? `Version ${manifest.version} \u00b7 published ${formatTime(manifest.publishedAt)}`
							: "CI publishes the manifest after the next EAS build."}
					</dd>
				</div>
				<div className="rounded-xl border border-gray-200 p-5 dark:border-gray-700">
					<dt className="text-gray-500 text-xs dark:text-text-secondary">
						Error reports
					</dt>
					<dd className="mt-2 font-semibold text-3xl tabular-nums">
						{reportCount.toLocaleString()}
					</dd>
					<dd className="mt-1 text-gray-500 text-xs dark:text-text-secondary">
						{reports.length === 0
							? "No automatic error reports yet."
							: `Showing the ${reports.length} most recent.`}
					</dd>
				</div>
			</dl>
			<section className="mt-8">
				<h2 className="mb-3 font-medium text-sm">Builds by user</h2>
				{versions.length ? (
					<ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
						{versions.map((version) => {
							const behind =
								manifest !== null &&
								version.versionCode < manifest.versionCode;
							return (
								<li
									key={`${version.userId}-${version.platform}`}
									className="flex items-center gap-3 px-2 py-3"
								>
									<span className="min-w-0 flex-1">
										<span className="block truncate font-medium text-sm">
											{version.user.name ||
												version.user.username ||
												version.user.email}
										</span>
										<span className="mt-1 block truncate text-gray-500 text-xs dark:text-text-secondary">
											{version.platform} \u00b7 last seen{" "}
											{formatTime(version.lastSeenAt)}
										</span>
									</span>
									<span className="shrink-0 text-sm tabular-nums">
										{version.appVersion} ({version.versionCode})
									</span>
									{behind ? (
										<span className="shrink-0 rounded-full bg-amber-500/10 px-2 py-0.5 text-amber-600 text-xs dark:text-amber-400">
											Behind
										</span>
									) : (
										<span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-600 text-xs dark:text-emerald-400">
											Latest
										</span>
									)}
								</li>
								);
							})}
					</ul>
				) : (
					<div className="rounded-xl border border-gray-200 px-5 py-10 text-center dark:border-gray-700">
						<p className="text-gray-500 text-sm dark:text-text-secondary">
							No heartbeats yet. Builds appear here once users open the
							new app version.
						</p>
					</div>
				)}
			</section>
			{topErrors.length > 0 && (
				<section className="mt-8">
					<h2 className="mb-3 font-medium text-sm">
						Most common errors (last {reports.length} reports)
					</h2>
					<ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
						{topErrors.map(([summary, count]) => (
							<li key={summary} className="flex items-center gap-3 px-2 py-3">
								<span className="min-w-0 flex-1 truncate text-sm">
									{summary}
								</span>
								<span className="shrink-0 text-sm tabular-nums">
									{count} \u00d7
								</span>
							</li>
						))}
					</ul>
				</section>
			)}
			<section className="mt-8">
				<h2 className="mb-3 font-medium text-sm">Recent error reports</h2>
				{reports.length ? (
					<ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
						{reports.map((report) => (
							<li key={report.id} className="px-2 py-3">
								<span className="block truncate font-medium text-sm">
									{report.summary}
								</span>
								<span className="mt-1 block truncate text-gray-500 text-xs dark:text-text-secondary">
									{report.user?.name || report.user?.username || "Signed out"}
									{report.appVersion
										? ` \u00b7 ${report.appVersion}${report.versionCode ? ` (${report.versionCode})` : ""}`
										: ""}
									{` \u00b7 ${report.entryCount} log entries \u00b7 ${formatTime(report.receivedAt)}`}
								</span>
							</li>
						))}
					</ul>
				) : (
					<div className="rounded-xl border border-gray-200 px-5 py-10 text-center dark:border-gray-700">
						<p className="text-gray-500 text-sm dark:text-text-secondary">
							No error reports yet.
						</p>
					</div>
				)}
			</section>
		</PageContent>
	);
}
