"use client";
import { mediaLabel } from "@wave/db/schemas/media.schemas";
import { type Chat, useChatStore, useSharedChatList } from "@wave/state";
import { Search, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { BoatArt, LighthouseArt } from "@/components/brand/Illustrations";
import ChatBox from "@/components/dashboard/chat/ChatBox";
import ChatItemMenu from "@/components/dashboard/chat/ChatItemMenu";
import ChatNotifications, {
	notificationsEnabled,
} from "@/components/dashboard/chat/ChatNotifications";
import { useChatPreferences } from "@/hooks/useChatPreferences";
import { pusherClient } from "@/lib/pusher-client";
import { trpc } from "@/lib/trpc-client";

export default function ChatSidebarList({
	initialChats,
	name,
	userId,
}: {
	initialChats: Chat[];
	name: string;
	userId: string;
}) {
	const { preferences, update: updatePreference } = useChatPreferences(userId);
	const preferencesRef = useRef(preferences);
	preferencesRef.current = preferences;
	const [search, setSearch] = useState("");
	const [unreadOnly, setUnreadOnly] = useState(false);
	const chats = useChatStore((state) => state.chats);
	const { chatId } = useParams<{ chatId?: string }>();
	const router = useRouter();
	const active = useRef(chatId);
	active.current = chatId;
	const utils = trpc.useUtils();
	const query = trpc.chat.getUserChats.useQuery(undefined, {
		initialData: initialChats,
		refetchOnWindowFocus: true,
		refetchInterval: 15000,
		staleTime: 0,
	});
	const markDelivered = trpc.message.markDelivered.useMutation();
	const markDeliveredMutate = useRef(markDelivered.mutate);
	markDeliveredMutate.current = markDelivered.mutate;
	const deliveredQueue = useRef(new Set<string>());
	const deliveredTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	useSharedChatList({
		userId,
		chats: query.data ?? initialChats,
		pusherClient,
		isReading: (id) =>
			active.current === id &&
			document.hasFocus() &&
			document.visibilityState === "visible",
		onListChanged: () => {
			void utils.chat.getUserChats.invalidate();
		},
		onDelivered: (chatIds) => {
			for (const id of chatIds) deliveredQueue.current.add(id);
			if (deliveredTimer.current) return;
			deliveredTimer.current = setTimeout(() => {
				deliveredTimer.current = null;
				const batch = [...deliveredQueue.current].slice(0, 100);
				deliveredQueue.current.clear();
				if (batch.length) markDeliveredMutate.current({ chatIds: batch });
			}, 150);
		},
		onIncoming: (chat, message) => {
			if (preferencesRef.current[chat.id]?.muted) return;
			const title = chat.name || chat.title || "New message";
			const description =
				message.content || mediaLabel(message.messageType) || "New message";
			toast(title, {
				description,
				action: {
					label: "Open",
					onClick: () => router.push(`/dashboard/chat/${chat.id}`),
				},
			});
			if (
				!document.hasFocus() &&
				"Notification" in window &&
				Notification.permission === "granted" &&
				notificationsEnabled()
			) {
				const notification = new Notification(title, {
					body: description,
					tag: message.id,
				});
				notification.onclick = () => {
					window.focus();
					router.push(`/dashboard/chat/${chat.id}`);
					notification.close();
				};
			}
		},
	});
	const allChats = chats.length ? chats : (query.data ?? initialChats);
	const unreadChats = allChats.filter(
		(chat) => chat.unseenMessageCount > 0,
	).length;
	const term = search.trim().toLocaleLowerCase();
	const visibleChats = allChats
		.toSorted(
			(a, b) =>
				Number(!!preferences[b.id]?.pinned) -
				Number(!!preferences[a.id]?.pinned),
		)
		.filter(
			(chat) =>
				(!unreadOnly || chat.unseenMessageCount > 0) &&
				(!term ||
					[chat.title, chat.name || name, chat.lastMessage].some((value) =>
						value.toLocaleLowerCase().includes(term),
					)),
		);
	return (
		<>
			<div className="shrink-0 space-y-3 border-line border-b px-4 pb-4">
				<div className="relative">
					<Search
						size={16}
						aria-hidden="true"
						className="absolute top-1/2 left-3 -translate-y-1/2 text-gray-400"
					/>
					<input
						type="search"
						aria-label="Search conversations"
						placeholder="Search conversations"
						value={search}
						onChange={(event) => setSearch(event.target.value)}
						className="h-11 w-full rounded-2xl border border-transparent bg-raised pr-9 pl-9 text-sm outline-none transition-all placeholder:text-muted-ink focus:border-gold-bright focus:bg-card focus:ring-4 focus:ring-gold-bright/15"
					/>
					{search && (
						<button
							type="button"
							aria-label="Clear conversation search"
							onClick={() => setSearch("")}
							className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-gray-500 hover:bg-raised"
						>
							<X size={14} />
						</button>
					)}
				</div>
				<div className="flex items-center gap-2">
					{[false, true].map((unread) => (
						<button
							key={String(unread)}
							type="button"
							aria-pressed={unreadOnly === unread}
							onClick={() => setUnreadOnly(unread)}
							className={`rounded-full px-4 py-1.5 font-medium text-xs transition-all active:scale-95 ${unreadOnly === unread ? "hz-own shadow-soft" : "bg-raised text-muted-ink hover:text-ink"}`}
						>
							{unread ? `Unread (${unreadChats})` : `All (${allChats.length})`}
						</button>
					))}
				</div>
			</div>
			{query.isError && (
				<div
					role="status"
					className="flex items-center justify-between gap-2 px-4 py-2 text-amber-700 text-xs dark:text-amber-400"
				>
					Could not refresh chats.
					<button
						type="button"
						disabled={query.isFetching}
						onClick={() => void query.refetch()}
						className="rounded px-2 py-1 underline disabled:opacity-50"
					>
						Retry
					</button>
				</div>
			)}
			<nav
				aria-label="Conversations"
				className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3"
			>
				{visibleChats.map((chat, index) => (
					<div
						key={chat.id}
						className="group relative animate-rise"
						style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
					>
						<Link
							href={`/dashboard/chat/${chat.id}`}
							prefetch={index < 8 ? true : null}
							aria-current={chatId === chat.id ? "page" : undefined}
							className="block rounded-[20px] outline-none focus-visible:ring-2 focus-visible:ring-gold-bright"
						>
							<ChatBox
								chat={chat}
								name={name}
								active={chatId === chat.id}
								pinned={preferences[chat.id]?.pinned}
								muted={preferences[chat.id]?.muted}
							/>
						</Link>
						<ChatItemMenu
							chat={chat}
							label={chat.title || chat.name || name}
							preference={preferences[chat.id]}
							onUpdate={(change) => updatePreference(chat.id, change)}
						/>
					</div>
				))}
				{!visibleChats.length && (
					<div
						role="status"
						className="flex flex-col items-center px-4 py-12 text-center"
					>
						{term ? (
							<LighthouseArt className="mb-3 w-40" />
						) : (
							<BoatArt className="mb-3 w-40" />
						)}
						<p className="font-display text-2xl text-ink">
							{term
								? "No conversations found"
								: unreadOnly
									? "You're all caught up"
									: "Your conversations start here"}
						</p>
						<p className="mt-1 text-gray-500 text-xs leading-relaxed">
							{term
								? "Try another name or message."
								: unreadOnly
									? "New unread messages will appear here."
									: "Use New message to start a conversation."}
						</p>
					</div>
				)}
			</nav>
			<div className="shrink-0 border-line border-t">
				<ChatNotifications />
			</div>
		</>
	);
}
