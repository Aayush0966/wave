"use client";
import type { MessageFull } from "@wave/db";
import { useChatStore } from "@wave/state";
import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { deserializeMessage } from "@/lib/deserialize-message";
import { trpc } from "@/lib/trpc-client";
import { useChatRoom } from "../../../hooks/useChatRoom";
import { useLoadOlderMessages } from "../../../hooks/useLoadOlderMessages";
import PersonAvatar from "../PersonAvatar";
import Message from "./Message";

type MessageListType = {
	initialMessages: MessageFull[];
	senderId: string;
	chatId: string;
	initialHasMore: boolean;
	cursor: string | null | undefined;
	participantNames?: Readonly<Record<string, string>>;
	participantPhotos?: Readonly<Record<string, string | null>>;
};
const GhostAnimation = dynamic(() => import("../GhostAnimation"));
const EMPTY_IDS: string[] = [];
type History = { ids: string[]; hasOlder: boolean; hasNewer: boolean };

function cacheHistory(messages: Parameters<typeof deserializeMessage>[0][]) {
	useChatStore.getState().cacheMessages(messages.map(deserializeMessage));
	return messages.map((message) => message.id);
}

function latestReadReceipts(messages: MessageFull[], senderId: string) {
	const assigned = new Set([senderId]);
	const markers = new Map<string, string[]>();
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i];
		if (
			!message ||
			message.senderId !== senderId ||
			message.deletedBy.some((d) => d.deleteType === "EVERYONE")
		)
			continue;
		const readers: string[] = [];
		for (const { chatParticipantId } of message.seenBy) {
			if (assigned.has(chatParticipantId)) continue;
			assigned.add(chatParticipantId);
			readers.push(chatParticipantId);
		}
		if (readers.length) markers.set(message.id, readers);
	}
	return markers;
}

const MessageList = ({
	initialMessages,
	senderId,
	chatId,
	initialHasMore,
	cursor,
	participantNames = {},
	participantPhotos = {},
}: MessageListType) => {
	const contentRef = useRef<HTMLDivElement>(null);
	const followBottom = useRef(true);
	const containerRef = useRef<HTMLDivElement>(null);
	// 1. Seed Zustand store on mount / chat switch
	useLayoutEffect(() => {
		useChatStore.getState().setInitialMessages(chatId, initialMessages);
	}, [chatId, initialMessages]);

	// 2. Read messages directly from Zustand
	const messageIds = useChatStore(
		(state) => state.chatMessages[chatId] ?? EMPTY_IDS,
	);
	const messagesById = useChatStore((state) => state.messagesById);
	const liveMessages = useMemo(
		() =>
			messageIds === EMPTY_IDS
				? initialMessages
				: messageIds
						.map((id) => messagesById[id])
						.filter((msg): msg is MessageFull => Boolean(msg)),
		[initialMessages, messageIds, messagesById],
	);

	const focusRequest = useChatStore((state) =>
		state.messageFocus?.chatId === chatId ? state.messageFocus : null,
	);
	const [history, setHistory] = useState<History | null>(null);
	const hidden = useChatStore((state) => state.hiddenMessageIds);
	const messages = history
		? history.ids.flatMap((id) => {
				const message = messagesById[id];
				return message && !hidden[id] ? [message] : [];
			})
		: liveMessages;
	const [highlightedId, setHighlightedId] = useState<string | null>(null);
	const [finding, setFinding] = useState(false);
	const [paging, setPaging] = useState<"older" | "newer" | null>(null);
	const focus = useRef<string | null>(null);
	const position = useRef<{ id: string; top: number } | null>(null);
	const request = useRef<AbortController | null>(null);
	const previousMessageIds = useRef(new Set<string>());
	const newestMessageId = liveMessages.at(-1)?.id;
	const readReceipts = latestReadReceipts(messages, senderId);
	const client = trpc.useUtils().client;

	useChatRoom(chatId, senderId, liveMessages);
	const { loadMore, hasMore, isLoading, cancelScrollRestore } =
		useLoadOlderMessages({
			chatId,
			initialNextCursor: cursor,
			initialHasMore,
		});

	useEffect(() => {
		if (!focusRequest) return;
		request.current?.abort();
		const controller = new AbortController();
		request.current = controller;
		setPaging(null);
		position.current = null;
		cancelScrollRestore();
		followBottom.current = false;
		setHighlightedId(null);
		const { messageId } = focusRequest;
		const jump = async () => {
			try {
				if (useChatStore.getState().chatMessages[chatId]?.includes(messageId)) {
					focus.current = messageId;
					setHistory(null);
					setHighlightedId(messageId);
					return;
				}
				setFinding(true);
				const page = await client.message.context.query(
					{ chatId, messageId },
					{ signal: controller.signal },
				);
				if (controller.signal.aborted) return;
				if (!page || useChatStore.getState().hiddenMessageIds[messageId]) {
					toast.error("This message is no longer available.");
					return;
				}
				focus.current = messageId;
				setHistory({
					ids: cacheHistory(page.messages),
					hasOlder: page.hasOlder,
					hasNewer: page.hasNewer,
				});
				setHighlightedId(messageId);
			} catch {
				if (!controller.signal.aborted)
					toast.error("Couldn’t load this message. Try selecting it again.");
			} finally {
				if (!controller.signal.aborted) setFinding(false);
			}
		};
		void jump();
		return () => controller.abort();
	}, [chatId, client, focusRequest, cancelScrollRestore]);

	useEffect(() => () => request.current?.abort(), []);

	const pageHistory = async (direction: "older" | "newer") => {
		if (!history || finding || paging) return;
		const messageId =
			direction === "older" ? history.ids[0] : history.ids.at(-1);
		if (!messageId) return;
		const controller = new AbortController();
		request.current = controller;
		setPaging(direction);
		try {
			const page = await client.message.context.query(
				{ chatId, messageId, direction },
				{ signal: controller.signal },
			);
			if (controller.signal.aborted) return;
			if (!page) throw new Error("Missing history");
			const ids = cacheHistory(page.messages);
			if (direction === "older") {
				const anchor = document.getElementById(`message-${messageId}`);
				if (anchor)
					position.current = {
						id: messageId,
						top: anchor.getBoundingClientRect().top,
					};
			}
			setHistory({
				ids:
					direction === "older"
						? [...ids, ...history.ids]
						: [...history.ids, ...ids],
				hasOlder: direction === "older" ? page.hasOlder : history.hasOlder,
				hasNewer: direction === "newer" ? page.hasNewer : history.hasNewer,
			});
		} catch {
			if (!controller.signal.aborted)
				toast.error("Couldn’t load more messages.");
		} finally {
			if (!controller.signal.aborted) setPaging(null);
		}
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: Scroll after the selected window has committed.
	useLayoutEffect(() => {
		const container = containerRef.current;
		if (!container) return;
		if (focus.current) {
			const target = document.getElementById(`message-${focus.current}`);
			focus.current = null;
			if (target) {
				const within =
					target.getBoundingClientRect().top -
					container.getBoundingClientRect().top;
				container.scrollTo({
					top:
						container.scrollTop +
						within -
						(container.clientHeight - target.offsetHeight) / 2,
					behavior: "instant",
				});
			}
		}
		if (position.current) {
			const anchor = document.getElementById(`message-${position.current.id}`);
			if (anchor)
				container.scrollTop +=
					anchor.getBoundingClientRect().top - position.current.top;
			position.current = null;
		}
	}, [history, highlightedId, focusRequest]);

	useEffect(() => {
		if (!highlightedId) return;
		const timer = setTimeout(() => setHighlightedId(null), 2500);
		return () => clearTimeout(timer);
	}, [highlightedId]);

	// A new final message means a send or receive; prepending history leaves it unchanged.
	useLayoutEffect(() => {
		const previous = previousMessageIds.current;
		const addedNewest = newestMessageId && !previous.has(newestMessageId);
		previousMessageIds.current = new Set(messageIds);
		if (addedNewest && !history && !finding && !highlightedId) {
			followBottom.current = true;
			const container = containerRef.current;
			container?.scrollTo({ top: container.scrollHeight, behavior: "instant" });
		} else if (messageIds.some((id) => !previous.has(id))) {
			// Loading history must keep the reader's position, including late media loads.
			followBottom.current = false;
		}
	}, [messageIds, newestMessageId, history, finding, highlightedId]);

	useLayoutEffect(() => {
		const container = containerRef.current;
		const content = contentRef.current;
		if (!container || !content) return;
		// Images, video metadata, and composer resizing can change the bottom after render.
		const observer = new ResizeObserver(() => {
			if (followBottom.current) {
				container.scrollTo({
					top: container.scrollHeight,
					behavior: "instant",
				});
			}
		});
		observer.observe(content);
		observer.observe(container);
		return () => observer.disconnect();
	}, []);

	const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
		const target = e.currentTarget;
		if (
			!history &&
			!finding &&
			target.scrollHeight - target.scrollTop - target.clientHeight <= 4
		) {
			followBottom.current = true;
		}
		if (
			!history &&
			!finding &&
			target.scrollTop <= 100 &&
			hasMore &&
			!isLoading
		) {
			loadMore(target);
		}
	};

	return (
		<>
			{history && (
				<div className="flex shrink-0 items-center justify-between gap-2 border-gray-200 border-b px-4 py-2 text-xs dark:border-gray-700">
					<span>Viewing earlier messages</span>
					<button
						type="button"
						className="font-medium text-emerald-700 dark:text-emerald-400"
						onClick={() => {
							request.current?.abort();
							setFinding(false);
							setPaging(null);
							setHighlightedId(null);
							followBottom.current = true;
							setHistory(null);
						}}
					>
						Back to latest
					</button>
				</div>
			)}
			<div
				ref={containerRef}
				onScroll={handleScroll}
				onWheel={(event) => {
					if (event.deltaY < 0) followBottom.current = false;
				}}
				onTouchStart={() => {
					followBottom.current = false;
				}}
				onPointerDown={() => {
					followBottom.current = false;
				}}
				onKeyDownCapture={(event) => {
					if (["ArrowUp", "PageUp", "Home"].includes(event.key))
						followBottom.current = false;
				}}
				className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8"
			>
				<div ref={contentRef} className="flex min-h-full flex-col gap-3">
					{history?.hasOlder && (
						<button
							type="button"
							disabled={!!paging || finding}
							className="self-center rounded px-3 py-2 text-xs hover:bg-gray-100 dark:hover:bg-gray-800"
							onClick={() => void pageHistory("older")}
						>
							{paging === "older" ? "Loading…" : "Load older messages"}
						</button>
					)}
					{(finding || (!history && isLoading)) && (
						<div className="py-2 text-center text-gray-500 text-xs dark:text-gray-400">
							{finding ? "Finding message…" : "Loading older messages…"}
						</div>
					)}
					{messages.length ? (
						messages.map((message) => {
							const readers = readReceipts.get(message.id);
							return (
								<div
									key={message.id}
									id={`message-${message.id}`}
									className={`rounded-2xl transition-colors ${highlightedId === message.id ? "bg-emerald-50 ring-2 ring-emerald-500/50 dark:bg-emerald-950/30" : ""}`}
								>
									{message.messageType === "SYSTEM" ? (
										<p className="px-8 py-2 text-center text-muted-foreground text-xs">
											{message.content}
										</p>
									) : (
										<Message message={message} currentUserId={senderId} />
									)}
									{readers && (
										<div className="mt-1 flex justify-end gap-1 px-1">
											{readers.map((readerId) => {
												const readerName = participantNames[readerId] ?? "Seen";
												return (
													<span
														key={readerId}
														title={`Seen by ${readerName}`}
														className="inline-flex"
													>
														<PersonAvatar
															name={readerName}
															image={participantPhotos[readerId]}
															className="size-4 text-[9px]"
														/>
													</span>
												);
											})}
										</div>
									)}
								</div>
							);
						})
					) : (
						<div className="m-auto max-w-sm text-center text-gray-500 text-sm dark:text-gray-400">
							No messages yet. Start the conversation below.
							<GhostAnimation />
						</div>
					)}
					{history?.hasNewer && (
						<button
							type="button"
							disabled={!!paging || finding}
							className="self-center rounded px-3 py-2 text-xs hover:bg-gray-100 dark:hover:bg-gray-800"
							onClick={() => void pageHistory("newer")}
						>
							{paging === "newer" ? "Loading…" : "Load newer messages"}
						</button>
					)}
				</div>
			</div>
		</>
	);
};

export default MessageList;
