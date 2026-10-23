export type UpdateCheck =
	| { status: "current" | "unsupported" | "available" | "ready" }
	| { status: "failed" | "notice"; message: string };

export function summarizeUpdate(native: UpdateCheck): string {
	if ("message" in native) return native.message;
	if (native.status === "available") return "An Android update is available.";
	return native.status === "current"
		? "You’re up to date."
		: "Updates are unavailable in this build.";
}
