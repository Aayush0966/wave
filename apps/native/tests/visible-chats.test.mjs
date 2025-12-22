import assert from "node:assert/strict";
import test from "node:test";
import { getVisibleChats } from "../lib/visible-chats.ts";

test("a new account can open Chats on Android without Array.toSorted", (t) => {
	const descriptor = Object.getOwnPropertyDescriptor(
		Array.prototype,
		"toSorted",
	);
	if (descriptor) {
		delete Array.prototype.toSorted;
		t.after(() =>
			Object.defineProperty(Array.prototype, "toSorted", descriptor),
		);
	}
	assert.deepEqual(getVisibleChats(Object.freeze([]), {}, "", false, ""), []);
});

test("pins keep their relative order and sorting preserves the cached inbox", () => {
	const chats = Object.freeze([
		{
			id: "a",
			name: "Ana",
			title: "",
			lastMessage: "hi",
			unseenMessageCount: 1,
		},
		{
			id: "b",
			name: "Bo",
			title: "",
			lastMessage: "hi",
			unseenMessageCount: 0,
		},
		{
			id: "c",
			name: "Cy",
			title: "",
			lastMessage: "HI!",
			unseenMessageCount: 2,
		},
	]);
	const preferences = { b: { pinned: true }, c: { pinned: true } };
	const ids = (items) => items.map((item) => item.id);
	assert.deepEqual(ids(getVisibleChats(chats, preferences, "", false, "")), [
		"b",
		"c",
		"a",
	]);
	assert.deepEqual(ids(getVisibleChats(chats, preferences, " hi ", true, "")), [
		"c",
		"a",
	]);
	assert.deepEqual(ids(chats), ["a", "b", "c"]);
});
