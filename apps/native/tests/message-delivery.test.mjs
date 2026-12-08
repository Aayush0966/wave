import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { useChatStore } from "../../../packages/state/src/chat.store.ts";

const store = useChatStore.getState;
const saved = {
	id: "server-1",
	chatId: "chat",
	senderId: "sender",
	clientMessageId: "send-1",
	content: "hello",
	createdAt: new Date(0),
	updatedAt: new Date(0),
	messageStatus: "SENT",
	deletedBy: [],
	seenBy: [],
};
const pending = { ...saved, id: "temp-send-1", messageStatus: "PENDING" };
const ack = () => store().replaceMessage(saved, pending.id);
const echo = () => store().addMessage(saved);
const sync = () => store().mergeMessages("chat", [saved], "sender");
const history = () => store().prependMessages("chat", [saved]);
const initial = () => store().setInitialMessages("chat", [saved]);

beforeEach(() => useChatStore.setState(useChatStore.getInitialState(), true));

for (const [name, first] of Object.entries({
	echo,
	ack,
	sync,
	history,
	initial,
})) {
	test(`one bubble throughout delivery when ${name} arrives first`, (t) => {
		store().sendMessage(pending);
		const states = [];
		t.after(
			useChatStore.subscribe((state) =>
				states.push([...state.chatMessages.chat]),
			),
		);
		first();
		assert.deepEqual(store().chatMessages.chat, [saved.id]);
		assert.equal(store().messagesById[pending.id], undefined);
		assert.equal(store().messagesById[saved.id].messageStatus, "SENT");
		ack();
		echo();
		sync();
		history();
		store().sendMessage(pending);
		assert.ok(states.every((ids) => ids.length === 1 && ids[0] === saved.id));
	});
}

test("a late send response preserves a receipt delivered by realtime", () => {
	store().sendMessage(pending);
	echo();
	store().markMessageAsSeen({
		messageId: saved.id,
		chatParticipantId: "reader",
		seenAt: new Date(),
	});
	ack();
	assert.equal(
		store().messagesById[saved.id].seenBy[0].chatParticipantId,
		"reader",
	);
});

test("another sender reusing a client ID has a separate row", () => {
	store().sendMessage(pending);
	store().addMessage({ ...saved, id: "other-id", senderId: "other" });
	assert.deepEqual(store().chatMessages.chat, [pending.id, "other-id"]);
	ack();
	assert.deepEqual(store().chatMessages.chat, [saved.id, "other-id"]);
});

test("a refreshed first page fills gaps and preserves live message changes", () => {
	const earlier = { ...saved, id: "earlier", createdAt: new Date(1) };
	const later = { ...saved, id: "later", createdAt: new Date(3) };
	const missing = { ...saved, id: "missing", createdAt: new Date(2) };
	store().setInitialMessages("chat", [earlier, later]);
	store().updateMessage({
		...later,
		content: "edited",
		updatedAt: new Date(4),
	});
	store().hideMessage("chat", earlier.id);

	store().setInitialMessages("chat", [earlier, missing, later]);

	assert.deepEqual(store().chatMessages.chat, [missing.id, later.id]);
	assert.equal(store().messagesById[later.id].content, "edited");
});

test("two identical texts confirmed out of order keep both bubbles in place", () => {
	const second = { ...saved, id: "server-2", clientMessageId: "send-2" };
	store().sendMessage(pending);
	store().sendMessage({
		...pending,
		id: "temp-send-2",
		clientMessageId: "send-2",
	});
	store().addMessage(second);
	assert.deepEqual(store().chatMessages.chat, [pending.id, second.id]);
	ack();
	assert.deepEqual(store().chatMessages.chat, [saved.id, second.id]);
});

test("markMessagesDelivered transitions only SENT messages in the target chat", () => {
	const otherChat = { ...saved, id: "other-chat-msg", chatId: "other" };
	store().setInitialMessages("chat", [saved]);
	store().sendMessage({
		...pending,
		id: "temp-send-2",
		clientMessageId: "send-2",
	});
	store().setInitialMessages("other", [otherChat]);

	store().markMessagesDelivered("chat", [
		saved.id,
		"temp-send-2",
		otherChat.id,
	]);

	assert.equal(store().messagesById[saved.id].messageStatus, "DELIVERED");
	assert.equal(store().messagesById["temp-send-2"].messageStatus, "PENDING");
	assert.equal(store().messagesById[otherChat.id].messageStatus, "SENT");
});

test("catch-up keeps unchanged history and publishes a changed page once", (t) => {
	const messages = Array.from({ length: 100 }, (_, index) => ({
		...saved,
		id: `message-${index}`,
		clientMessageId: `client-${index}`,
		createdAt: new Date(index),
		seenBy: [],
	}));
	store().setInitialMessages("chat", messages);
	const timeline = store().chatMessages.chat;
	let updates = 0;
	t.after(useChatStore.subscribe(() => updates++));

	store().mergeMessages("chat", structuredClone(messages), "sender");
	assert.equal(updates, 0);
	assert.equal(store().chatMessages.chat, timeline);

	const changed = structuredClone(messages);
	changed[0].content = "edited";
	changed[1].seenBy.push({ chatParticipantId: "reader", seenAt: new Date(10) });
	store().mergeMessages("chat", changed, "sender");
	assert.equal(updates, 1);
	assert.equal(store().chatMessages.chat, timeline);
	assert.equal(store().messagesById[changed[0].id].content, "edited");
	assert.equal(store().messagesById[changed[1].id].seenBy.length, 1);
	assert.equal(store().messagesById[changed[2].id], messages[2]);
});

test("catch-up updates reply previews and keeps delete-for-me messages hidden", () => {
	const reply = {
		...saved,
		id: "reply",
		clientMessageId: null,
		createdAt: new Date(1),
		replyToId: saved.id,
		replyTo: { id: saved.id, content: saved.content, deletedBy: [] },
	};
	const hidden = { ...reply, id: "hidden", createdAt: new Date(2) };
	store().setInitialMessages("chat", [saved, reply, hidden]);
	store().mergeMessages(
		"chat",
		[
			{ ...saved, content: "edited", updatedAt: new Date(3) },
			reply,
			{
				...hidden,
				deletedBy: [{ deleteType: "SELF", chatParticipantId: "sender" }],
			},
		],
		"sender",
	);
	assert.deepEqual(store().chatMessages.chat, [saved.id, reply.id]);
	assert.equal(store().messagesById[reply.id].replyTo.content, "edited");

	store().mergeMessages("chat", [saved, hidden], "sender");
	assert.deepEqual(store().chatMessages.chat, [saved.id, reply.id]);
	assert.equal(store().messagesById[saved.id].content, "edited");
});
