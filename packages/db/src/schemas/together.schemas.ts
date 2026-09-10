import { z } from "zod";
import { messageContentSchema } from "./message.schemas";

const chatId = z.string().min(1, "Chat ID is required");

export const MAX_NICKNAME_LENGTH = 40;
export const setNicknameSchema = z.object({
	userId: z.string().min(1),
	nickname: z.string().trim().max(MAX_NICKNAME_LENGTH).nullable(),
});

export const MOMENT_KINDS = ["anniversary", "countdown", "birthday"] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];
export const MAX_MOMENTS_PER_CHAT = 12;
export const saveMomentSchema = z.object({
	chatId,
	id: z.string().min(1).optional(),
	kind: z.enum(MOMENT_KINDS),
	title: z.string().trim().min(1, "Give it a name").max(60),
	emoji: z.string().trim().min(1).max(16),
	date: z.iso.datetime(),
});
export const removeMomentSchema = z.object({ id: z.string().min(1) });

export const MAX_PINS_PER_CHAT = 3;
export const pinMessageSchema = z.object({
	messageId: z.string().min(1),
	pinned: z.boolean(),
});

/** Scheduled messages may wait up to a year. */
export const MAX_SCHEDULE_AHEAD_MS = 366 * 24 * 60 * 60 * 1000;
export const MAX_SCHEDULED_PER_CHAT = 50;
const futureDate = z.iso
	.datetime()
	.refine(
		(value) => new Date(value).getTime() > Date.now() + 30_000,
		"Pick a time at least a minute from now",
	)
	.refine(
		(value) => new Date(value).getTime() < Date.now() + MAX_SCHEDULE_AHEAD_MS,
		"Pick a time within the next year",
	);
export const scheduleMessageSchema = z.object({
	chatId,
	clientMessageId: z.string().uuid(),
	content: messageContentSchema,
	sendAt: futureDate,
});
export const updateScheduledMessageSchema = z.object({
	id: z.string().min(1),
	content: messageContentSchema.optional(),
	sendAt: futureDate.optional(),
});

export const sendStickerSchema = z.object({
	chatId,
	stickerId: z.string().min(1),
	clientMessageId: z.string().uuid(),
	replyToId: z.string().min(1).optional(),
});
export const STICKER_SHAPES = [
	"circle",
	"heart",
	"star",
	"squircle",
	"full",
] as const;
export type StickerShape = (typeof STICKER_SHAPES)[number];
export const MAX_STICKERS = 120;

export const CLIENT_KINDS = ["ios", "android", "web"] as const;
export type ClientKind = (typeof CLIENT_KINDS)[number];
export const ACTIVE_STATES = ["active", "background"] as const;
export const PRESENCE_FRESH_MS = 150_000;
export type ActiveState = (typeof ACTIVE_STATES)[number];
export const heartbeatSchema = z.object({
	state: z.enum(ACTIVE_STATES),
	client: z.enum(CLIENT_KINDS),
	timeZone: z.string().max(64).optional(),
});
export const PEER_ACTIVITIES = ["viewing", "recording", "left"] as const;
export type PeerActivity = (typeof PEER_ACTIVITIES)[number];
export const peerActivitySchema = z.object({
	chatId,
	activity: z.enum(PEER_ACTIVITIES),
});

/** The client sends local-calendar day ranges so "a month ago today" follows the viewer's time zone. */
export const memoryRangesSchema = z.object({
	ranges: z
		.array(
			z.object({
				label: z.string().min(1).max(40),
				from: z.iso.datetime(),
				to: z.iso.datetime(),
			}),
		)
		.min(1)
		.max(8)
		.refine(
			(ranges) =>
				ranges.every(
					({ from, to }) =>
						new Date(to).getTime() > new Date(from).getTime() &&
						new Date(to).getTime() - new Date(from).getTime() <=
							26 * 60 * 60 * 1000,
				),
			"Each range must cover one day",
		),
});
