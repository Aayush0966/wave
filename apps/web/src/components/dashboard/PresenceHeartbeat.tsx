"use client";

import { useEffect } from "react";
import { trpc } from "@/lib/trpc-client";

export default function PresenceHeartbeat({ userId }: { userId: string }) {
	const { client } = trpc.useUtils();
	useEffect(() => {
		if (!userId) return;
		const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		const beat = () => {
			const state =
				document.visibilityState === "visible" && document.hasFocus()
					? "active"
					: "background";
			void client.presence.heartbeat
				.mutate({ state, client: "web", timeZone })
				.catch(() => {});
		};
		beat();
		const timer = window.setInterval(beat, 60_000);
		document.addEventListener("visibilitychange", beat);
		window.addEventListener("focus", beat);
		window.addEventListener("blur", beat);
		window.addEventListener("online", beat);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", beat);
			window.removeEventListener("focus", beat);
			window.removeEventListener("blur", beat);
			window.removeEventListener("online", beat);
		};
	}, [client, userId]);
	return null;
}
