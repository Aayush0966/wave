import assert from "node:assert/strict";
import test from "node:test";
import { parseChatPreferences } from "../../../packages/state/src/chat-preferences.ts";

test("conversation appearance round-trips alongside existing preferences", () => {
	const preferences = {
		legacy: { pinned: true, muted: false },
		custom: {
			pinned: false,
			muted: true,
			theme: "lavender",
			wallpaper: "dusk",
			quickEmoji: "❤️",
		},
	};
	assert.deepEqual(
		parseChatPreferences(JSON.stringify(preferences)),
		preferences,
	);
});

test("new theme and composer settings survive a device reload", () => {
	const raw = JSON.stringify({
		chat: {
			pinned: false,
			muted: false,
			theme: "neon",
			wallpaper: "aurora",
			hideQuickEmoji: true,
			sendOnEnter: true,
		},
	});
	assert.deepEqual(parseChatPreferences(raw), JSON.parse(raw));
});

test("unknown appearance choices fall back without losing pin or mute settings", () => {
	const raw = JSON.stringify({
		chat: {
			pinned: true,
			muted: true,
			theme: "future-theme",
			wallpaper: ["sand"],
			quickEmoji: "constructor",
		},
	});
	assert.deepEqual(parseChatPreferences(raw), {
		chat: { pinned: true, muted: true },
	});
});
