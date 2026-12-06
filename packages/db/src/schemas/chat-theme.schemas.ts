import { z } from "zod";

/** Keep in step with `chatThemes` in @wave/state. */
export const sharedChatThemes = [
	"wave",
	"ocean",
	"lavender",
	"rose",
	"ember",
	"midnight",
	"matcha",
	"neon",
] as const;

export const setChatThemeSchema = z.object({
	chatId: z.string().min(1),
	theme: z.enum(sharedChatThemes),
});

export const themeDisplayName = (theme: string) =>
	theme.charAt(0).toUpperCase() + theme.slice(1);
