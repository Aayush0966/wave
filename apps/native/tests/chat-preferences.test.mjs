import assert from "node:assert/strict";
import test from "node:test";
import { setChatThemeSchema } from "../../../packages/db/src/schemas/chat-theme.schemas.ts";
import {
	animatedChatThemeNames,
	themeDisplayName,
} from "../../../packages/db/src/schemas/chat-themes.ts";
import { parseChatPreferences } from "../../../packages/state/src/chat-preferences.ts";
import {
	appColors,
	appThemeNames,
	parseAppTheme,
} from "../lib/theme-colors.ts";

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

test("each animated theme saves locally, passes server validation, and has a readable notice", () => {
	for (const [theme, label] of Object.entries(animatedChatThemeNames)) {
		const preference = { theme, pinned: false, muted: false };
		const raw = JSON.stringify({ chat: preference });
		assert.deepEqual(parseChatPreferences(raw).chat, preference);
		assert.equal(
			setChatThemeSchema.parse({ chatId: "chat", theme }).theme,
			theme,
		);
		assert.equal(themeDisplayName(theme), label);
	}
	assert.equal(
		setChatThemeSchema.safeParse({ chatId: "chat", theme: "glacier" }).success,
		false,
	);
});

test("app themes restore and provide distinct palettes in light and dark mode", () => {
	const themes = Object.keys(appThemeNames);
	for (const theme of themes) {
		assert.equal(parseAppTheme(theme), theme);
		assert.notEqual(
			appColors(theme, "light").background,
			appColors(theme, "dark").background,
		);
	}
	for (const mode of ["light", "dark"]) {
		const backgrounds = new Set(
			themes.map((theme) => appColors(theme, mode).background),
		);
		assert.equal(backgrounds.size, themes.length);
	}
	assert.equal(parseAppTheme("cinema"), "wave");
	assert.equal(parseAppTheme(null), "wave");
});
