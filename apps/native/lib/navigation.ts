import { router } from "expo-router";
import { activeChat } from "./active-chat";
import { createNavigationGuard } from "./navigation-guard";

export { createNavigationGuard };

const guard = createNavigationGuard();

export function pushOnce(key: string, navigate: () => void) {
	if (!guard.shouldNavigate(key)) return false;
	navigate();
	return true;
}

export function openSettings() {
	return pushOnce("settings", () => router.navigate("/settings"));
}

export function openChat(chatId: string) {
	if (!chatId || activeChat.isReading(chatId)) return false;
	return pushOnce(`chat:${chatId}`, () =>
		router.push({
			pathname: "/chat/[chatId]",
			params: { chatId },
		}),
	);
}
