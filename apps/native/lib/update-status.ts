export type UpdateCheck =
	| { status: "current" | "unsupported" | "available" | "ready" }
	| { status: "failed" | "notice"; message: string };

export function summarizeUpdates(
	native: UpdateCheck,
	ota: UpdateCheck,
): string {
	const messages = [native, ota].flatMap((result) =>
		"message" in result ? [result.message] : [],
	);
	const statuses = [
		native.status === "available" ? "An Android update is available." : "",
		ota.status === "ready" ? "Update ready. Restart to apply it." : "",
		...messages,
	].filter(Boolean);
	if (statuses.length) return statuses.join(" ");
	return native.status === "current" || ota.status === "current"
		? "You’re up to date."
		: "Updates are unavailable in this build.";
}
