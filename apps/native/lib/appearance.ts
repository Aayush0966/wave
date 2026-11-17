import { create } from "@wave/state";
import { storage } from "./storage";
import { type AppTheme, parseAppTheme } from "./theme-colors";

export type Appearance = "light" | "dark" | "system";
const APPEARANCE_KEY = "wave-appearance";
const APP_THEME_KEY = "wave-app-theme";
const BANNERS_KEY = "wave-chat-notifications";
const HAPTICS_KEY = "wave-haptics";
const MEMORIES_KEY = "wave-on-this-day";
const EFFECTS_KEY = "wave-message-effects";

type PreferencesStore = {
	appearance: Appearance;
	appTheme: AppTheme;
	bannersEnabled: boolean;
	hapticsEnabled: boolean;
	/** Full-screen effects for words like "happy birthday". */
	effectsEnabled: boolean;
	memoriesEnabled: boolean;
	setMemoriesEnabled: (enabled: boolean) => void;
	setAppearance: (appearance: Appearance) => void;
	setAppTheme: (appTheme: AppTheme) => Promise<boolean>;
	setBannersEnabled: (enabled: boolean) => void;
	setHapticsEnabled: (enabled: boolean) => void;
	setEffectsEnabled: (enabled: boolean) => void;
};

let themeWrite = Promise.resolve(true);

export const usePreferencesStore = create<PreferencesStore>()((set) => ({
	appearance: "system",
	appTheme: "wave",
	bannersEnabled: true,
	hapticsEnabled: true,
	effectsEnabled: true,
	memoriesEnabled: true,
	setMemoriesEnabled: (memoriesEnabled) => {
		set({ memoriesEnabled });
		void storage.set(MEMORIES_KEY, memoriesEnabled ? "on" : "off");
	},
	setAppearance: (appearance) => {
		set({ appearance });
		void storage.set(APPEARANCE_KEY, appearance);
	},
	setAppTheme: (appTheme) => {
		themeWrite = themeWrite.then(async () => {
			const saved = await storage.set(APP_THEME_KEY, appTheme);
			if (saved) set({ appTheme });
			return saved;
		});
		return themeWrite;
	},
	setBannersEnabled: (bannersEnabled) => {
		set({ bannersEnabled });
		void storage.set(BANNERS_KEY, bannersEnabled ? "on" : "off");
	},
	setHapticsEnabled: (hapticsEnabled) => {
		set({ hapticsEnabled });
		void storage.set(HAPTICS_KEY, hapticsEnabled ? "on" : "off");
	},
	setEffectsEnabled: (effectsEnabled) => {
		set({ effectsEnabled });
		void storage.set(EFFECTS_KEY, effectsEnabled ? "on" : "off");
	},
}));

/** Restores device preferences as the app starts. */
export async function restorePreferences() {
	const [appearance, appTheme, banners, haptics, effects, memories] =
		await Promise.all([
			storage.get(APPEARANCE_KEY),
			storage.get(APP_THEME_KEY),
			storage.get(BANNERS_KEY),
			storage.get(HAPTICS_KEY),
			storage.get(EFFECTS_KEY),
			storage.get(MEMORIES_KEY),
		]);
	const saved: Appearance =
		appearance === "light" || appearance === "dark" ? appearance : "system";
	usePreferencesStore.setState({
		appearance: saved,
		appTheme: parseAppTheme(appTheme),
		bannersEnabled: banners !== "off",
		hapticsEnabled: haptics !== "off",
		effectsEnabled: effects !== "off",
		memoriesEnabled: memories !== "off",
	});
}
