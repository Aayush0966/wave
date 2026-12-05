import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import { usePreferencesStore } from "./appearance";

const run = (effect: () => Promise<void>) => {
	if (Platform.OS === "web" || !usePreferencesStore.getState().hapticsEnabled)
		return;
	effect().catch(() => {});
};

/** Haptics confirm physical gestures: a send, a long-press lift, a swipe crossing its threshold. */
export const haptics = {
	tap: () => run(() => Haptics.selectionAsync()),
	lift: () =>
		run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
	send: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
	warn: () =>
		run(() =>
			Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
		),
};
