import { AppState } from "react-native";

let openChatId: string | null = null;

/** The conversation on screen, so arriving messages there are not counted or announced as unread. */
export const activeChat = {
	set: (chatId: string | null) => {
		openChatId = chatId;
	},
	isReading: (chatId: string) =>
		openChatId === chatId && AppState.currentState === "active",
};
