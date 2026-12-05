import { create } from "@wave/state";
import { colorScheme } from "nativewind";
import { storage } from "./storage";

export type Appearance = "light" | "dark" | "system";
const APPEARANCE_KEY = "wave-appearance";
const BANNERS_KEY = "wave-chat-notifications";
const HAPTICS_KEY = "wave-haptics";
const EFFECTS_KEY = "wave-message-effects";

type PreferencesStore = {
	appearance: Appearance;
	bannersEnabled: boolean;
	hapticsEnabled: boolean;
	/** Full-screen effects for words like "happy birthday". */
	effectsEnabled: boolean;
	setAppearance: (appearance: Appearance) => void;
	setBannersEnabled: (enabled: boolean) => void;
	setHapticsEnabled: (enabled: boolean) => void;
	setEffectsEnabled: (enabled: boolean) => void;
};

export const usePreferencesStore = create<PreferencesStore>()((set) => ({
	appearance: "system",
	bannersEnabled: true,
	hapticsEnabled: true,
	effectsEnabled: true,
	setAppearance: (appearance) => {
		colorScheme.set(appearance);
		set({ appearance });
		void storage.set(APPEARANCE_KEY, appearance);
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

/** Applies saved device preferences before the first screen renders. */
export async function restorePreferences() {
	const [appearance, banners, haptics, effects] = await Promise.all([
		storage.get(APPEARANCE_KEY),
		storage.get(BANNERS_KEY),
		storage.get(HAPTICS_KEY),
		storage.get(EFFECTS_KEY),
	]);
	const saved: Appearance =
		appearance === "light" || appearance === "dark" ? appearance : "system";
	colorScheme.set(saved);
	usePreferencesStore.setState({
		appearance: saved,
		bannersEnabled: banners !== "off",
		hapticsEnabled: haptics !== "off",
		effectsEnabled: effects !== "off",
	});
}
