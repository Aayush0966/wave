"use client";
import { useChatStore } from "@wave/state";
import { useEffect, useState } from "react";

export default function ChatPresence({
	chatId,
	senderId,
}: {
	chatId: string;
	senderId: string;
}) {
	const members = useChatStore((state) => state.presenceByChat[chatId]);
	const typing = useChatStore((state) => state.typingByChat[chatId]);
	const connection = useChatStore((state) => state.connectionState);
	const sync = useChatStore((state) => state.syncState[chatId]);
	const [now, setNow] = useState(0);
	useEffect(() => {
		setNow(Date.now());
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);
	const typers = Object.entries(typing ?? {})
		.filter(([id, item]) => id !== senderId && item.expiresAt > now)
		.map(([, item]) => item.name);
	const online = members?.some((id) => id !== senderId);
	const label =
		connection !== "connected"
			? "Reconnecting…"
			: sync === "retrying"
				? "Connection restored. Retrying sync…"
				: typers.length
					? `${typers.join(", ")} typing…`
					: online
						? "Online"
						: "Offline";
	return (
		<p
			aria-live="polite"
			className={`flex items-center gap-2 text-xs ${online ? "text-gold-ink" : "text-muted-ink"}`}
		>
			{online && connection === "connected" && (
				<span aria-hidden="true" className="relative flex size-2">
					<span className="absolute inset-0 animate-ring rounded-full bg-gold-bright" />
					<span className="relative size-2 rounded-full bg-gold-bright" />
				</span>
			)}
			<span className="truncate">{label}</span>
		</p>
	);
}
