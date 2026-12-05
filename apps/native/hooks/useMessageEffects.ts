import type { MessageFull } from "@wave/db";
import { detectEffect } from "@wave/state";
import { useEffect, useRef } from "react";
import { playOnce } from "@/lib/effects";

const FRESH_MS = 60_000;
const UNREAD_WINDOW_MS = 48 * 60 * 60 * 1000;
const effectKey = (message: MessageFull) =>
	message.clientMessageId
		? `${message.senderId}:${message.clientMessageId}`
		: message.id;

/**
 * Plays a message's screen effect once: when it is sent or arrives while the chat is open,
 * or when you open a chat with an unread one from the last two days.
 * `messages` is newest first.
 */
export function useMessageEffects(senderId: string, messages: MessageFull[]) {
	const checkedUnread = useRef(false);
	const newest = messages[0];
	const newestKey = newest ? effectKey(newest) : null;

	useEffect(() => {
		if (checkedUnread.current || !messages.length) return;
		checkedUnread.current = true;
		const unread = messages.find(
			(message) =>
				message.senderId !== senderId &&
				!message.seenBy.some((seen) => seen.chatParticipantId === senderId) &&
				Date.now() - new Date(message.createdAt).getTime() < UNREAD_WINDOW_MS &&
				detectEffect(message.content),
		);
		const effect = unread && detectEffect(unread.content);
		if (unread && effect) void playOnce(effectKey(unread), effect);
	}, [messages, senderId]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: Only a new newest message should trigger an effect.
	useEffect(() => {
		if (!newest || !newestKey) return;
		const effect = detectEffect(newest.content);
		if (effect && Date.now() - new Date(newest.createdAt).getTime() < FRESH_MS)
			void playOnce(newestKey, effect);
	}, [newestKey]);
}
