import assert from "node:assert/strict";
import test from "node:test";
import {
	presetChatWallpapers,
	setChatBackgroundSchema,
} from "../../../packages/db/src/schemas/chat-background.ts";
import { setChatThemeSchema } from "../../../packages/db/src/schemas/chat-theme.schemas.ts";
import {
	animatedChatThemeNames,
	themeDisplayName,
} from "../../../packages/db/src/schemas/chat-themes.ts";
import {
	animatedWallpapers,
	parseChatPreferences,
} from "../../../packages/state/src/chat-preferences.ts";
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
			theme: "afterglow",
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
			theme: "orbit",
			wallpaper: "haze",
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
			theme: "neon-noir",
			wallpaper: ["sand"],
			quickEmoji: "constructor",
		},
	});
	assert.deepEqual(parseChatPreferences(raw), {
		chat: { pinned: true, muted: true },
	});
});

test("each animated theme saves locally, passes server validation, and has a readable notice", () => {
	assert.deepEqual(animatedChatThemeNames, {
		afterglow: "Love Story",
		orbit: "Deep Orbit",
		"rain-on-glass": "Rain on Glass",
		"paper-lanterns": "Paper Lanterns",
		"tidal-glass": "Tidal Glass",
		cinema: "Movie Night",
		skyline: "Hero City",
		hyperspace: "Hyperspace",
		"digital-rain": "Digital Rain",
		arcade: "Neon Arcade",
		enchanted: "Enchanted Forest",
	});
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
	for (const theme of ["ocean", "glacier"]) {
		assert.equal(
			setChatThemeSchema.safeParse({ chatId: "chat", theme }).success,
			false,
		);
	}
	assert.ok(animatedWallpapers.includes("fireflies"));
	assert.ok(animatedWallpapers.includes("haze"));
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

test("a photo preview is restored only with its saved photo URI", () => {
	const thumbhash = "GUwCHwBxiJd3d4iIiJg=";
	const photo = {
		wallpaper: "photo",
		wallpaperImage: "file:///private/wallpapers/uuid.jpg",
		wallpaperThumbhash: thumbhash,
	};
	const stored = parseChatPreferences(
		JSON.stringify({
			current: photo,
			missing: { wallpaper: "photo", wallpaperThumbhash: thumbhash },
			invalid: { ...photo, wallpaperThumbhash: "not base64" },
		}),
	);
	assert.equal(stored.current.wallpaperThumbhash, thumbhash);
	assert.equal(stored.missing.wallpaperThumbhash, undefined);
	assert.equal(stored.invalid.wallpaperThumbhash, undefined);
});

test("shared backgrounds accept every preset and require a photo version for dimming", () => {
	for (const style of ["theme", ...presetChatWallpapers]) {
		assert.equal(
			setChatBackgroundSchema.parse({ chatId: "chat", style }).style,
			style,
		);
	}
	assert.equal(
		setChatBackgroundSchema.safeParse({ chatId: "chat", style: "photo" })
			.success,
		false,
	);
	const photoId = "60883a78-75a5-4230-b70d-64886224b059";
	assert.equal(
		setChatBackgroundSchema.parse({ chatId: "chat", photoId, dim: 0 }).dim,
		0,
	);
	assert.equal(
		setChatBackgroundSchema.safeParse({ chatId: "chat", photoId, dim: 0.9 })
			.success,
		false,
	);
	assert.equal(
		setChatBackgroundSchema.safeParse({ chatId: "chat", dim: 0.2 }).success,
		false,
	);
});
