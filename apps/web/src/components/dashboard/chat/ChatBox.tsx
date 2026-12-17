"use client";
import type { Chat } from "@wave/state";
import { Ban, BellOff, Pin } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import PersonAvatar from "@/components/dashboard/PersonAvatar";
import { formatChatTime } from "@/lib/format-chat-time";

const ChatBox = ({
	chat,
	name,
	active = false,
	pinned = false,
	muted = false,
}: {
	chat: Chat;
	name: string;
	active?: boolean;
	pinned?: boolean;
	muted?: boolean;
}) => {
	const [now, setNow] = useState<number | null>(null);
	useEffect(() => {
		setNow(Date.now());
		const timer = setInterval(() => setNow(Date.now()), 30_000);
		return () => clearInterval(timer);
	}, []);

	return (
		<div
			className={`group flex min-h-19 min-w-0 items-center rounded-[20px] border py-3 pr-9 pl-3 transition-all duration-300 ${active ? "border-gold-bright/45 bg-raised shadow-soft" : "border-transparent hover:translate-x-0.5 hover:bg-raised/60"}`}
		>
			<div className="relative h-12 w-12 shrink-0">
				{chat.image ? (
					<Image
						alt="profile image"
						src={chat.image}
						unoptimized={chat.image?.startsWith("/api/user/avatar/")}
						width={48}
						height={48}
						className="h-12 w-12 rounded-full object-cover ring-2 ring-line transition-all duration-300 group-hover:ring-gold-bright/60"
					/>
				) : (
					<PersonAvatar
						name={chat.title || chat.name || "?"}
						className="h-12 w-12"
					/>
				)}
			</div>

			<div className="ml-3 flex min-w-0 flex-1 flex-col justify-center space-y-1">
				<div className="flex items-center justify-between">
					<div className="flex min-w-0 items-center gap-1.5">
						<h3 className="truncate font-semibold text-gray-900 text-sm dark:text-text-primary">
							{chat.title
								? chat.title
								: chat.name
									? chat.name
									: name
										? name
										: "Unknown"}
						</h3>
						{pinned && (
							<span title="Pinned" className="shrink-0 text-gray-400">
								<Pin size={11} />
								<span className="sr-only">Pinned</span>
							</span>
						)}
						{chat.blockedByMe && (
							<span title="Blocked" className="shrink-0 text-gray-400">
								<Ban size={11} />
								<span className="sr-only">Blocked</span>
							</span>
						)}
						{muted && (
							<span
								title="Notifications muted"
								className="shrink-0 text-gray-400"
							>
								<BellOff size={11} />
								<span className="sr-only">Notifications muted</span>
							</span>
						)}
					</div>
					<span className="ml-2 shrink-0 text-[10px] text-gray-500 dark:text-text-secondary">
						{chat.time && now !== null ? formatChatTime(chat.time, now) : ""}
					</span>
				</div>
				<div className="flex items-center justify-between">
					<p
						className={`flex-1 truncate text-sm leading-relaxed ${chat.unseenMessageCount > 0 ? "font-medium text-gray-900 dark:text-gray-100" : "text-gray-500 dark:text-text-secondary"}`}
					>
						{chat.lastMessage && chat.lastMessageSentBy === chat.participantId
							? "You: "
							: ""}
						{chat.lastMessage || "Start a conversation"}
					</p>
					{chat.unseenMessageCount > 0 && (
						<div className="ml-3 flex h-5 min-w-5 animate-pop items-center justify-center rounded-full bg-terra px-1 font-semibold text-surface text-xs">
							{chat.unseenMessageCount > 99 ? "99+" : chat.unseenMessageCount}
							<span className="sr-only"> unread messages</span>
						</div>
					)}
				</div>
			</div>
		</div>
	);
};

export default ChatBox;
