import assert from "node:assert/strict";
import test from "node:test";
import createChatRepository from "../../../packages/db/src/repositories/chat.repository.ts";
import { useChatStore } from "../../../packages/state/src/chat.store.ts";
import { restorePreferences, usePreferencesStore } from "../lib/appearance.ts";
import { storage } from "../lib/storage.ts";
import { appColors, isLandscape, parseAppTheme } from "../lib/theme-colors.ts";

test("On this day defaults on and survives restarts independently of color mode", async (t) => {
	const values = new Map();
	t.mock.method(storage, "get", async (key) => values.get(key) ?? null);
	t.mock.method(storage, "set", async (key, value) => {
		values.set(key, value);
		return true;
	});
	await restorePreferences();
	assert.equal(usePreferencesStore.getState().memoriesEnabled, true);
	const { setMemoriesEnabled, setAppearance } = usePreferencesStore.getState();
	setMemoriesEnabled(false);
	setAppearance("dark");
	usePreferencesStore.setState(usePreferencesStore.getInitialState());
	await restorePreferences();
	assert.equal(usePreferencesStore.getState().memoriesEnabled, false);
	assert.equal(usePreferencesStore.getState().appearance, "dark");
	setMemoriesEnabled(true);
	await restorePreferences();
	assert.equal(usePreferencesStore.getState().memoriesEnabled, true);
});

test("Koshi and Moonrise leave other saved app palettes distinct", () => {
	assert.equal(appColors("wave", "light").bubbleOwn, "#0E5138");
	assert.equal(appColors("wave", "dark").bubbleOwn, "#B2C8F8");
	for (const mode of ["light", "dark"]) {
		assert.notEqual(
			appColors("wave", mode).background,
			appColors("glacier", mode).background,
		);
	}
});

test("inbox previews batch only visible last photos and skip blocked or unsent media", async () => {
	const ids = ["visible", "blocked", "unsent", "text"];
	const repo = createChatRepository({
		chat: {
			findMany: async () =>
				ids.map((id) => ({
					id,
					chatParticipants: [
						{ userId: "me", id: "p" },
						{ userId: id, user: { name: id } },
					],
				})),
		},
		userBlock: {
			findMany: async () => [{ blockerId: "me", blockedId: "blocked" }],
		},
		nickname: { findMany: async () => [] },
		message: {
			groupBy: async () => [],
			findFirst: async ({ where: { chatId } }) => ({
				id: chatId,
				createdAt: new Date(),
				messageType: chatId === "text" ? "TEXT" : "IMAGE",
				deletedBy: chatId === "unsent" ? [{ id: "deleted" }] : [],
			}),
		},
		messageAttachment: {
			findMany: async ({ where }) => {
				assert.deepEqual(where.messageId.in, ["visible"]);
				return [
					{ messageId: "visible", attachmentUrl: "/api/chat/media/a.jpg" },
				];
			},
		},
	});
	const rows = await repo.getUserChats("me");
	assert.deepEqual(
		rows.filter((row) => row.lastPhotoUrl).map((row) => row.id),
		["visible"],
	);
});

test("a new message and an unsend each clear the previous inbox thumbnail", () => {
	const store = useChatStore.getState();
	store.setChats([{ id: "a", unseenMessageCount: 0 }]);
	const photo = {
		id: "photo",
		chatId: "a",
		senderId: "peer",
		createdAt: new Date(),
		updatedAt: new Date(),
		messageType: "IMAGE",
		deletedBy: [],
		MessageAttachment: [{ attachmentUrl: "/api/chat/media/a.jpg" }],
	};
	const preview = () => useChatStore.getState().chats[0].lastPhotoUrl;
	store.incrementUnreadCount("a", 1, photo);
	assert.equal(preview(), photo.MessageAttachment[0].attachmentUrl);
	store.incrementUnreadCount("a", 1, {
		...photo,
		id: "text",
		messageType: "TEXT",
		content: "Hi",
		MessageAttachment: [],
	});
	assert.equal(preview(), undefined);
	store.incrementUnreadCount("a", 1, photo);
	store.applyUnsentMessage({
		...photo,
		deletedBy: [{ deleteType: "EVERYONE" }],
	});
	assert.equal(preview(), undefined);
	store.incrementUnreadCount("a", 1, { ...photo, id: "private" });
	assert.equal(preview(), photo.MessageAttachment[0].attachmentUrl);
	store.hideMessage("a", "private");
	assert.equal(preview(), undefined);
});

test("scenic themes restore by name and removed themes fall back to Wave", () => {
	for (const key of ["lagoon", "alpenglow", "wave"]) {
		assert.equal(parseAppTheme(key), key);
		assert.equal(isLandscape(key), true);
		assert.notEqual(
			appColors(key, "light").background,
			appColors(key, "dark").background,
		);
	}
	for (const old of ["dune", "orchid"])
		assert.equal(parseAppTheme(old), "wave");
	for (const plain of ["graphite", "glacier"])
		assert.equal(isLandscape(plain), false);
});
