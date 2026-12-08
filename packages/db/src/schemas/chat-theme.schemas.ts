import { z } from "zod";
import { sharedChatThemes } from "./chat-themes";

export { sharedChatThemes, themeDisplayName } from "./chat-themes";

export const setChatThemeSchema = z.object({
	chatId: z.string().min(1),
	theme: z.enum(sharedChatThemes),
});
