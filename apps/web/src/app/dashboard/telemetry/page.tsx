import { NUDGE_COOLDOWN_MS } from "@wave/api/update-nudges";
import { prisma } from "@wave/db";
import type { Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import ErrorReportList from "@/components/dashboard/ErrorReportList";
import NudgeButton from "@/components/dashboard/NudgeButton";
import PageContent from "@/components/dashboard/PageContent";
import { isTelemetryAdmin } from "@/lib/telemetry-admin";
import { getServerSession } from "@/lib/trpc-server";

/** UTC timestamp, so the time shown never depends on the server timezone. */
function formatTime(date: Date): string {
	return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

type LogEntry = {
	ts?: unknown;
	level?: unknown;
	tag?: unknown;
	message?: unknown;
	details?: unknown;
};

function asEntries(value: unknown): LogEntry[] {
	if (!Array.isArray(value)) return [];
	return value.filter(
		(entry): entry is LogEntry =>
			!!entry && typeof entry === "object" && "message" in entry,
	);
}

function entryText(entry: LogEntry): string {
	return [entry.message, entry.details, entry.tag]
		.filter((part) => typeof part === "string")
		.join(" ");
}

type SearchParams = {
	q?: string;
	user?: string;
	level?: string;
	device?: string;
	more?: string;
};

function href(params: Record<string, string | undefined>): Route {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value) search.set(key, value);
	}
	const query = search.toString();
	// The query string is built dynamically, so it can't be a statically
	// known route: the cast keeps Next's typed routes happy.
	return (
		query ? `/dashboard/telemetry?${query}` : "/dashboard/telemetry"
	) as Route;
}

export default async function TelemetryPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	const params = await searchParams;
	const session = await getServerSession();
	if (!isTelemetryAdmin(session?.user?.email)) {
		redirect("/dashboard/chat");
	}
	const query = (params.q ?? "").trim();
	const levelFilter =
		params.level === "error" ||
		params.level === "warn" ||
		params.level === "info"
			? params.level
			: "";
	const showMore = params.more === "1";
	const [versions, manifest, devices, reports, reportCount] = await Promise.all(
		[
			prisma.clientVersion.findMany({
				include: {
					user: { select: { name: true, username: true, email: true } },
				},
				orderBy: { lastSeenAt: "desc" },
			}),
			prisma.updateManifest.findUnique({ where: { id: "latest" } }),
			prisma.pushDevice.findMany({
				include: {
					session: {
						include: {
							user: {
								select: { name: true, username: true, email: true },
							},
						},
					},
				},
				orderBy: { lastSeenAt: "desc" },
			}),
			prisma.clientErrorReport.findMany({
				include: {
					user: { select: { name: true, username: true } },
				},
				orderBy: { receivedAt: "desc" },
				take: showMore ? 200 : 50,
			}),
			prisma.clientErrorReport.count(),
		],
	);
	const deviceFilter = params.device
		? devices.find((device) => device.token === params.device)
		: undefined;
	// A device's logs are its user's reports on the build it runs. Reports
	// carry no device id, so the user + build is the closest match.
	let filtered = reports.filter((report) => {
		if (deviceFilter) {
			if (report.userId !== deviceFilter.session.userId) return false;
			if (
				deviceFilter.versionCode !== null &&
				report.versionCode !== deviceFilter.versionCode
			)
				return false;
		} else if (params.user && report.userId !== params.user) {
			return false;
		}
		return true;
	});
	if (levelFilter) {
		filtered = filtered.filter((report) =>
			asEntries(report.entries).some((entry) => entry.level === levelFilter),
		);
	}
	if (query) {
		const needle = query.toLowerCase();
		filtered = filtered.filter((report) => {
			if (report.summary.toLowerCase().includes(needle)) return true;
			return asEntries(report.entries).some((entry) =>
				entryText(entry).toLowerCase().includes(needle),
			);
		});
	}
	const errorCounts = new Map<string, number>();
	for (const report of filtered) {
		errorCounts.set(report.summary, (errorCounts.get(report.summary) ?? 0) + 1);
	}
	const topErrors = [...errorCounts.entries()]
		.sort((a, b) => b[1] - a[1])
		.slice(0, 5);
	const filterUsers = new Map<string, string>();
	for (const version of versions) {
		filterUsers.set(
			version.userId,
			version.user.name || version.user.username || version.user.email,
		);
	}
	for (const report of reports) {
		if (report.userId && report.user) {
			filterUsers.set(
				report.userId,
				report.user.name || report.user.username || report.userId,
			);
		}
	}
	const behindDevices = devices.filter(
		(device) =>
			manifest !== null &&
			device.versionCode !== null &&
			device.versionCode < manifest.versionCode,
	).length;
	return (
		<PageContent
			title="Telemetry"
			description="Which build every device is on, recent app errors, and update nudges."
		>
			<dl className="grid grid-cols-2 gap-3">
				<div className="rounded-xl border border-gray-200 p-5 dark:border-gray-700">
					<dt className="text-gray-500 text-xs dark:text-text-secondary">
						Latest build
					</dt>
					<dd className="mt-2 font-semibold text-3xl tabular-nums">
						{manifest
							? `${manifest.version} (${manifest.versionCode})`
							: "Not published"}
					</dd>
					<dd className="mt-1 text-gray-500 text-xs dark:text-text-secondary">
						{manifest
							? `Published ${formatTime(manifest.publishedAt)}`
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
							: `${behindDevices} device${behindDevices === 1 ? "" : "s"} behind the latest build.`}
					</dd>
				</div>
			</dl>
			<section className="mt-8">
				<h2 className="mb-3 font-medium text-sm">Devices</h2>
				{devices.length ? (
					<ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
						{devices.map((device) => {
							const user = device.session.user;
							const mine = versions.filter(
								(version) => version.userId === device.session.userId,
							);
							const exact =
								device.versionCode !== null
									? mine.find(
											(version) => version.versionCode === device.versionCode,
										)
									: undefined;
							const latest = [...mine].sort(
								(a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime(),
							)[0];
							const platform = (exact ?? latest)?.platform ?? "Unknown";
							const behind =
								manifest !== null &&
								device.versionCode !== null &&
								device.versionCode < manifest.versionCode;
							const unknown = device.versionCode === null;
							const recentlyNudged =
								device.lastNudgedAt !== null &&
								Date.now() - device.lastNudgedAt.getTime() < NUDGE_COOLDOWN_MS;
							return (
								<li
									key={device.token}
									className="flex items-center gap-3 px-2 py-3"
								>
									<span className="min-w-0 flex-1">
										<span className="block truncate font-medium text-sm">
											{user.name || user.username || user.email}
										</span>
										<span className="mt-1 block truncate text-gray-500 text-xs dark:text-text-secondary">
											{platform} ·{" "}
											{device.appVersion
												? `${device.appVersion} (${device.versionCode})`
												: "Unknown build"}
											{device.updateId
												? ` · update ${device.updateId.slice(0, 8)}`
												: ""}
											{" · last seen "}
											{device.lastSeenAt
												? formatTime(device.lastSeenAt)
												: "never"}
										</span>
									</span>
									{behind ? (
										<NudgeButton
											token={device.token}
											nudgedLabel={
												recentlyNudged && device.lastNudgedAt
													? `Nudged ${formatTime(device.lastNudgedAt)}`
													: null
											}
										/>
									) : null}
									<Link
										href={href({
											device: device.token,
											q: params.q,
											user: params.user,
											level: levelFilter || undefined,
										})}
										className="shrink-0 rounded-full bg-gray-500/10 px-2 py-0.5 text-gray-500 text-xs hover:bg-gray-500/20 dark:text-text-secondary"
									>
										Logs
									</Link>
									{unknown ? (
										<span className="shrink-0 rounded-full bg-gray-500/10 px-2 py-0.5 text-gray-500 text-xs dark:text-text-secondary">
											Unknown
										</span>
									) : behind ? (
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
							No push devices yet. Devices appear here once they register for
							notifications.
						</p>
					</div>
				)}
			</section>
			<section className="mt-8">
				<h2 className="mb-3 font-medium text-sm">Builds by user</h2>
				{versions.length ? (
					<ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
						{versions.map((version) => {
							const behind =
								manifest !== null && version.versionCode < manifest.versionCode;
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
											{version.platform} · last seen{" "}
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
							No heartbeats yet. Builds appear here once users open the new app
							version.
						</p>
					</div>
				)}
			</section>
			{topErrors.length > 0 && (
				<section className="mt-8">
					<h2 className="mb-3 font-medium text-sm">
						Most common errors (last {filtered.length} reports)
					</h2>
					<ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
						{topErrors.map(([summary, count]) => (
							<li key={summary} className="flex items-center gap-3 px-2 py-3">
								<span className="min-w-0 flex-1 truncate text-sm">
									{summary}
								</span>
								<span className="shrink-0 text-sm tabular-nums">{count} ×</span>
							</li>
						))}
					</ul>
				</section>
			)}
			<section className="mt-8">
				<h2 className="mb-3 font-medium text-sm">
					{deviceFilter
						? `Logs for ${deviceFilter.session.user.name || deviceFilter.session.user.username || deviceFilter.session.user.email}'s device`
						: "Recent error reports"}
				</h2>
				<form
					method="get"
					action="/dashboard/telemetry"
					className="mb-4 flex flex-wrap items-center gap-2"
				>
					{deviceFilter ? (
						<input type="hidden" name="device" value={deviceFilter.token} />
					) : null}
					<input
						type="search"
						name="q"
						defaultValue={params.q ?? ""}
						placeholder="Search summary and log entries…"
						className="min-w-52 flex-1 rounded-lg border border-gray-200 bg-transparent px-3 py-1.5 text-sm dark:border-gray-700"
					/>
					<select
						name="user"
						defaultValue={params.user ?? ""}
						className="rounded-lg border border-gray-200 bg-transparent px-2 py-1.5 text-sm dark:border-gray-700"
					>
						<option value="">All users</option>
						{[...filterUsers.entries()].map(([id, label]) => (
							<option key={id} value={id}>
								{label}
							</option>
						))}
					</select>
					<select
						name="level"
						defaultValue={levelFilter}
						className="rounded-lg border border-gray-200 bg-transparent px-2 py-1.5 text-sm dark:border-gray-700"
					>
						<option value="">All levels</option>
						<option value="error">Errors</option>
						<option value="warn">Warnings</option>
						<option value="info">Info</option>
					</select>
					<button
						type="submit"
						className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm text-white dark:bg-gray-100 dark:text-gray-900"
					>
						Filter
					</button>
					{(query || params.user || levelFilter || deviceFilter) && (
						<Link
							href="/dashboard/telemetry"
							className="text-gray-500 text-sm hover:underline dark:text-text-secondary"
						>
							Clear
						</Link>
					)}
				</form>
				{deviceFilter && (
					<p className="mb-3 text-gray-500 text-xs dark:text-text-secondary">
						Showing reports from this device's user on build{" "}
						{deviceFilter.versionCode ?? "unknown"} ·{" "}
						<Link href="/dashboard/telemetry" className="hover:underline">
							Show all reports
						</Link>
					</p>
				)}
				<ErrorReportList reports={filtered} />
				{!showMore && reports.length >= 50 && (
					<p className="mt-3">
						<Link
							href={href({
								q: params.q,
								user: params.user,
								level: levelFilter || undefined,
								device: params.device,
								more: "1",
							})}
							className="text-sm hover:underline"
						>
							Show more (up to 200 reports)
						</Link>
					</p>
				)}
				{filtered.length === 0 && reports.length > 0 && (
					<p className="mt-3 text-gray-500 text-sm dark:text-text-secondary">
						No reports match these filters.
					</p>
				)}
			</section>
		</PageContent>
	);
}
