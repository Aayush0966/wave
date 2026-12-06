"use client";
import type { MessageFull } from "@wave/db";
import { useChatStore } from "@wave/state";
import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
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
	const messages = useMemo(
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
	const handledFocus = useRef<number | null>(null);
	const [highlightedId, setHighlightedId] = useState<string | null>(null);
	const [finding, setFinding] = useState(false);
	const previousMessageIds = useRef(new Set<string>());
	const newestMessageId = messages.at(-1)?.id;
	const readReceipts = useMemo(
		() => latestReadReceipts(messages, senderId),
		[messages, senderId],
	);

	useChatRoom(chatId, senderId, messages);

	const { loadMore, loadUntilMessage, hasMore, isLoading } =
		useLoadOlderMessages({
			chatId,
			initialNextCursor: cursor,
			initialHasMore,
		});

	useEffect(() => {
		if (!focusRequest) return;
		let cancelled = false;
		followBottom.current = false;
		setFinding(
			!useChatStore
				.getState()
				.chatMessages[chatId]?.includes(focusRequest.messageId),
		);
		void loadUntilMessage(focusRequest.messageId, containerRef.current).then(
			(found) => {
				if (cancelled) return;
				setFinding(false);
				if (!found)
					toast.error(
						"This message is no longer available. Try searching again.",
					);
			},
		);
		return () => {
			cancelled = true;
		};
	}, [focusRequest, loadUntilMessage, chatId]);

	useLayoutEffect(() => {
		if (
			!focusRequest ||
			handledFocus.current === focusRequest.requestId ||
			!messageIds.includes(focusRequest.messageId)
		)
			return;
		followBottom.current = false;
		const frame = requestAnimationFrame(() => {
			const element = document.getElementById(
				`message-${focusRequest.messageId}`,
			);
			if (!element) return;
			handledFocus.current = focusRequest.requestId;
			element.scrollIntoView({ behavior: "instant", block: "center" });
			setHighlightedId(focusRequest.messageId);
		});
		return () => cancelAnimationFrame(frame);
	}, [focusRequest, messageIds]);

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
		if (addedNewest) {
			followBottom.current = true;
			const container = containerRef.current;
			container?.scrollTo({ top: container.scrollHeight, behavior: "instant" });
		} else if (messageIds.some((id) => !previous.has(id))) {
			// Loading history must keep the reader's position, including late media loads.
			followBottom.current = false;
		}
	}, [messageIds, newestMessageId]);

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
		if (target.scrollHeight - target.scrollTop - target.clientHeight <= 4) {
			followBottom.current = true;
		}
		if (target.scrollTop <= 100 && hasMore && !isLoading) {
			loadMore(target);
		}
	};

	return (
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
				{(isLoading || finding) && (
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
			</div>
		</div>
	);
};

export default MessageList;
