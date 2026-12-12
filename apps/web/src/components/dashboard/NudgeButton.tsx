"use client";

import { useState } from "react";

/**
 * Pokes one behind device right now via /api/admin/nudge-device. The
 * server enforces the same 24-hour rule as the daily cron, so a double
 * click can never spam a device. After a successful nudge the button
 * turns into a "Nudged just now" label until the page reloads.
 */
export default function NudgeButton({
	token,
	nudgedLabel,
}: {
	token: string;
	/** Set when this device was nudged in the last 24h: the button stays off. */
	nudgedLabel: string | null;
}) {
	const [state, setState] = useState<"idle" | "sending" | "sent" | "error">(
		"idle",
	);
	if (nudgedLabel) {
		return (
			<span className="shrink-0 rounded-full bg-gray-500/10 px-2 py-0.5 text-gray-500 text-xs dark:text-text-secondary">
				{nudgedLabel}
			</span>
		);
	}
	return (
		<button
			type="button"
			disabled={state === "sending" || state === "sent"}
			onClick={async () => {
				if (state === "sending" || state === "sent") return;
				setState("sending");
				try {
					const response = await fetch("/api/admin/nudge-device", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ token }),
					});
					const result = (await response.json().catch(() => null)) as {
						nudged?: boolean;
					} | null;
					setState(response.ok && result?.nudged ? "sent" : "error");
				} catch {
					setState("error");
				}
			}}
			className="shrink-0 rounded-full bg-amber-500/10 px-2 py-0.5 text-amber-600 text-xs hover:bg-amber-500/20 disabled:opacity-60 dark:text-amber-400"
		>
			{state === "sending"
				? "Nudging…"
				: state === "sent"
					? "Nudged just now"
					: state === "error"
						? "Nudge failed — try again"
						: "Nudge"}
		</button>
	);
}
