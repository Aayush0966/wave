import assert from "node:assert/strict";
import test from "node:test";
import { resolveChatSummary } from "../../../packages/state/src/chat.store.ts";

test("resolveChatSummary prefers the inbox summary when present", () => {
	const listChat = {
		id: "chat-1",
		participantId: "p-1",
		otherUserId: "u-2",
		isBlocked: false,
		blockedByMe: false,
		title: "",
		image: null,
		lastMessage: "hey",
		name: "Ana",
		lastMessageSentBy: "p-1",
		time: "2026-01-01T00:00:00.000Z",
		unseenMessageCount: 2,
	};
	assert.equal(resolveChatSummary(listChat, null), listChat);
});

test("resolveChatSummary synthesizes a menu-ready chat before the inbox refreshes", () => {
	const resolved = resolveChatSummary(undefined, {
		id: "chat-2",
		participantId: "p-self",
		otherUserId: "u-other",
		isBlocked: true,
		blockedByMe: true,
		title: "",
		image: "https://example.com/avatar.png",
		name: "Bo",
	});
	assert.deepEqual(resolved, {
		id: "chat-2",
		participantId: "p-self",
		otherUserId: "u-other",
		isBlocked: true,
		blockedByMe: true,
		title: "",
		image: "https://example.com/avatar.png",
		name: "Bo",
		realName: null,
		lastMessage: "",
		lastMessageSentBy: "",
		time: null,
		unseenMessageCount: 0,
	});
});

test("resolveChatSummary returns null when neither inbox nor room metadata is ready", () => {
	assert.equal(resolveChatSummary(undefined, null), null);
});
