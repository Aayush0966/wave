/**
 * Telemetry dashboard: only visible to the admin emails in
 * TELEMETRY_ADMIN_EMAILS (comma-separated). Fails closed: without that env
 * var, nobody sees it — including the nudge actions.
 */
export function isTelemetryAdmin(email: string | null | undefined): boolean {
	if (!email) return false;
	const allowlist = (process.env.TELEMETRY_ADMIN_EMAILS ?? "")
		.split(",")
		.map((entry) => entry.trim().toLowerCase())
		.filter(Boolean);
	return allowlist.includes(email.toLowerCase());
}
