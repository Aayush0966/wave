import { z } from "zod";

export const MAX_MESSAGE_LENGTH = 2000;

export const messageContentSchema = z
	.string()
	.trim()
	.min(1)
	.max(MAX_MESSAGE_LENGTH);
export const createMessageSchema = z.object({
	clientMessageId: z.string().uuid(),
	replyToId: z.string().min(1).optional(),
	chatId: z.string().min(1, "Chat ID is required"),
	content: z
		.string()
		.trim()
		.min(1, "Message content is required")
		.max(MAX_MESSAGE_LENGTH)
		.optional(),
	messageType: z.literal("TEXT").default("TEXT"),
	senderId: z.string().min(1, "Sender ID is required"),
	messageStatus: z.enum(["PENDING", "SENT", "DELIVERED"]).default("SENT"),
});

export const getMessagesByChatIdSchema = z.object({
	chatId: z.string().min(1, "Chat ID is required"),
	limit: z.number().int().min(1).max(100).default(20),
	cursor: z.string().optional(),
});

export const createManyMessageSeenSchema = z.object({
	messageIds: z.array(z.string().min(1)).min(1).max(100),
	chatParticipantId: z.string().min(1).optional(),
	chatId: z.string().min(1),
});

export const MESSAGE_REACTION_EMOJIS = [
	"👍",
	"❤️",
	"😂",
	"😮",
	"😢",
	"🙏",
] as const;

// Keycaps, flags and joined emoji each count as one visual symbol.
const emojiSequence =
	/^(?:(?:[0-9#*]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}])*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*)\s*)+$/u;
export function isEmojiMessage(content?: string | null) {
	return !!content && emojiSequence.test(content.trim());
}

export const setMessageReactionSchema = z.object({
	messageId: z.string().min(1),
	emoji: z.enum(MESSAGE_REACTION_EMOJIS).nullable(),
});

export const unsendMessageSchema = z.object({ messageId: z.string().min(1) });

export const editMessageSchema = z.object({
	messageId: z.string().min(1),
	content: messageContentSchema,
});
export const syncMessagesSchema = z.object({
	chatId: z.string().min(1),
	since: z.iso.datetime(),
	cursor: z.string().optional(),
});
export const searchMessagesSchema = z.object({
	chatId: z.string().min(1),
	query: z.string().trim().min(1).max(200),
	cursor: z.string().optional(),
});

export const browseMessagesSchema = z
	.object({
		view: z.enum(["search", "saved", "shared"]),
		chatId: z.string().min(1).optional(),
		query: z.string().trim().max(200).optional(),
		personId: z.string().min(1).optional(),
		from: z.iso.datetime().optional(),
		before: z.iso.datetime().optional(),
		kind: z.enum(["all", "links", "media", "photos", "videos"]).default("all"),
		cursor: z.string().min(1).optional(),
	})
	.refine((input) => input.view !== "shared" || !!input.chatId);
