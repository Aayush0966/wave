"use client";
import { useChatStore } from "@wave/state";
import { useEffect, useState } from "react";

export default function TypingBubble({
	chatId,
	senderId,
}: {
	chatId: string;
	senderId: string;
}) {
	const typing = useChatStore((state) => state.typingByChat[chatId]);
	const [now, setNow] = useState(0);
	const active = !!typing && Object.keys(typing).length > 0;
	useEffect(() => {
		setNow(Date.now());
		if (!active) return;
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, [active]);
	const someone = Object.entries(typing ?? {}).some(
		([id, item]) => id !== senderId && item.expiresAt > now,
	);
	if (!someone) return null;
	return (
		<div
			aria-hidden="true"
			className="flex w-fit animate-pop items-center gap-1.5 rounded-[22px] rounded-bl-md border border-line bg-their px-4 py-4"
		>
			{[0, 1, 2].map((dot) => (
				<span
					key={dot}
					className="size-2 animate-bounce rounded-full bg-gold-bright"
					style={{ animationDelay: `${dot * 160}ms` }}
				/>
			))}
		</div>
	);
}
