import { create, type MessageEffect } from "@wave/state";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import { usePreferencesStore } from "./appearance";
import { storage } from "./storage";

const PLAYED_KEY = "wave-played-effects";
const MAX_REMEMBERED = 300;

type EffectsStore = {
	current: { effect: MessageEffect; id: number } | null;
	play: (effect: MessageEffect) => void;
	finish: (id: number) => void;
};

let nextId = 1;
export const useEffectsStore = create<EffectsStore>()((set, get) => ({
	current: null,
	play: (effect) => {
		if (!usePreferencesStore.getState().effectsEnabled) return;
		const id = nextId++;
		set({ current: { effect, id } });
		pulse(effect);
	},
	finish: (id) => {
		if (get().current?.id === id) set({ current: null });
	},
}));

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Each effect gets its own rhythm: a heartbeat for love, a crackle for fireworks. */
function pulse(effect: MessageEffect) {
	if (Platform.OS === "web" || !usePreferencesStore.getState().hapticsEnabled)
		return;
	const light = () =>
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	const medium = () =>
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
	const pattern: Record<MessageEffect, () => Promise<unknown>> = {
		hearts: async () => {
			for (let beat = 0; beat < 2; beat++) {
				await medium();
				await wait(140);
				await light();
				await wait(520);
			}
		},
		kisses: async () => {
			await light();
			await wait(90);
			await light();
		},
		confetti: () =>
			Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
		fireworks: async () => {
			for (const delay of [0, 520, 520, 380]) {
				await wait(delay);
				await medium();
			}
		},
		stars: () => Haptics.selectionAsync(),
		sunrise: () => Haptics.selectionAsync(),
		snow: () => Haptics.selectionAsync(),
	};
	void pattern[effect]().catch(() => {});
}

let played: Set<string> | null = null;
async function playedSet() {
	if (played) return played;
	try {
		const saved: unknown = JSON.parse((await storage.get(PLAYED_KEY)) ?? "[]");
		played = new Set(
			Array.isArray(saved)
				? saved.filter((id): id is string => typeof id === "string")
				: [],
		);
	} catch {
		played = new Set();
	}
	return played;
}

/** Plays an effect the first time this device sees the message, so reopening a chat does not replay it. */
export async function playOnce(messageId: string, effect: MessageEffect) {
	const seen = await playedSet();
	if (seen.has(messageId)) return;
	seen.add(messageId);
	if (seen.size > MAX_REMEMBERED) {
		const oldest = seen.values().next().value;
		if (oldest) seen.delete(oldest);
	}
	void storage.set(PLAYED_KEY, JSON.stringify([...seen]));
	useEffectsStore.getState().play(effect);
}
