import { create } from "@wave/state";
import { colorScheme } from "nativewind";
import { storage } from "./storage";

export type Appearance = "light" | "dark" | "system";
const APPEARANCE_KEY = "wave-appearance";
const BANNERS_KEY = "wave-chat-notifications";

type PreferencesStore = {
	appearance: Appearance;
	bannersEnabled: boolean;
	setAppearance: (appearance: Appearance) => void;
	setBannersEnabled: (enabled: boolean) => void;
};

export const usePreferencesStore = create<PreferencesStore>()((set) => ({
	appearance: "system",
	bannersEnabled: true,
	setAppearance: (appearance) => {
		colorScheme.set(appearance);
		set({ appearance });
		void storage.set(APPEARANCE_KEY, appearance);
	},
	setBannersEnabled: (bannersEnabled) => {
		set({ bannersEnabled });
		void storage.set(BANNERS_KEY, bannersEnabled ? "on" : "off");
	},
}));

/** Applies saved device preferences before the first screen renders. */
export async function restorePreferences() {
	const [appearance, banners] = await Promise.all([
		storage.get(APPEARANCE_KEY),
		storage.get(BANNERS_KEY),
	]);
	const saved: Appearance =
		appearance === "light" || appearance === "dark" ? appearance : "system";
	colorScheme.set(saved);
	usePreferencesStore.setState({
		appearance: saved,
		bannersEnabled: banners !== "off",
	});
}
