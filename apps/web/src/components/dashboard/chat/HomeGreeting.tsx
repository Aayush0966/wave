"use client";
import { useChatStore } from "@wave/state";
import { Command, UsersRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { openCommandPalette } from "@/components/dashboard/CommandPalette";
import PersonAvatar from "@/components/dashboard/PersonAvatar";

function greetingFor(hour: number) {
	if (hour < 5) return "Still up";
	if (hour < 12) return "Good morning";
	if (hour < 17) return "Good afternoon";
	if (hour < 22) return "Good evening";
	return "Good night";
}

export default function HomeGreeting({ name }: { name: string }) {
	// Time and date depend on the visitor's clock, so they render after mount.
	const [now, setNow] = useState<Date | null>(null);
	useEffect(() => {
		setNow(new Date());
		const timer = setInterval(() => setNow(new Date()), 60_000);
		return () => clearInterval(timer);
	}, []);
	const chats = useChatStore((state) => state.chats);
	const unread = chats.filter((chat) => chat.unseenMessageCount > 0);
	const first = name.trim().split(/\s+/)[0];
	if (!now) return null;
	return (
		<div className="hz-stagger max-w-md">
			<p className="font-semibold text-gold-ink text-xs uppercase tracking-[0.24em]">
				{now.toLocaleDateString(undefined, {
					weekday: "long",
					day: "numeric",
					month: "long",
				})}
			</p>
			<h2 className="mt-3 font-display text-6xl leading-none xl:text-7xl">
				{greetingFor(now.getHours())},
				{first && <span className="block text-gold-ink italic">{first}.</span>}
			</h2>
			<p className="mt-5 text-lg text-muted-ink leading-relaxed">
				{unread.length === 0
					? "The water is calm. You're all caught up."
					: unread.length === 1
						? "One conversation came in with the tide."
						: `${unread.length} conversations came in with the tide.`}
			</p>
			{unread.length > 0 && (
				<ul className="mt-6 space-y-2">
					{unread.slice(0, 3).map((chat) => (
						<li key={chat.id}>
							<Link
								href={`/dashboard/chat/${chat.id}`}
								className="flex items-center gap-3 rounded-3xl border border-line bg-card p-3 pr-5 transition-all hover:-translate-y-0.5 hover:shadow-soft"
							>
								<PersonAvatar
									name={chat.title || chat.name || "?"}
									image={chat.image}
								/>
								<span className="min-w-0 flex-1">
									<span className="block truncate font-medium text-sm">
										{chat.title || chat.name}
									</span>
									<span className="block truncate text-muted-ink text-xs">
										{chat.lastMessage}
									</span>
								</span>
								<span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-terra px-1.5 font-semibold text-surface text-xs">
									{chat.unseenMessageCount}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
			<div className="mt-7 flex flex-wrap gap-3">
				<button
					type="button"
					onClick={openCommandPalette}
					className="hz-button flex items-center gap-2 rounded-full px-6 py-3 font-medium text-sm"
				>
					<Command size={16} aria-hidden="true" />
					Jump to a chat
				</button>
				<Link
					href="/dashboard/friends"
					className="flex items-center gap-2 rounded-full border border-line bg-card px-6 py-3 font-medium text-sm transition-transform hover:-translate-y-px"
				>
					<UsersRound size={16} aria-hidden="true" />
					People
				</Link>
			</div>
		</div>
	);
}
