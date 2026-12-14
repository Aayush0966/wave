import type { Prisma, PrismaClient } from "@prisma/client";
import type { z } from "zod";
import type { browseMessagesSchema } from "../schemas/message.schemas";
import { MAX_PINS_PER_CHAT } from "../schemas/together.schemas";
import type { VoiceShape } from "../schemas/voice";
import createRepository from "./base.repository";

export const mediaAttachmentMessageInclude = {
	MessageAttachment: true,
	seenBy: true,
	reacts: true,
	deletedBy: true,
	replyTo: {
		select: {
			id: true,
			senderId: true,
			content: true,
			messageType: true,
			deletedBy: true,
		},
	},
} satisfies Prisma.MessageInclude;
const include = mediaAttachmentMessageInclude;
const visible = (participantId: string) => ({
	deletedBy: {
		none: { chatParticipantId: participantId, deleteType: "SELF" as const },
	},
});
const format = (
	message: Prisma.MessageGetPayload<{ include: typeof include }>,
	participantId?: string,
) => ({
	...message,
	seenBy: message.seenBy.filter(
		(seen) => seen.chatParticipantId !== message.senderId,
	),
	replyTo: message.replyTo?.deletedBy.some(
		(deleted) =>
			deleted.deleteType === "EVERYONE" ||
			deleted.chatParticipantId === participantId,
	)
		? null
		: message.replyTo,
});

function readableMessages(userId: string): Prisma.MessageWhereInput {
	return {
		chat: {
			deletedAt: null,
			chatParticipants: { some: { userId, removedAt: null } },
		},
		deletedBy: {
			none: {
				OR: [
					{ deleteType: "EVERYONE" },
					{ deleteType: "SELF", chatParticipant: { userId } },
				],
			},
		},
	};
}

export const createMessageRepository = (db: PrismaClient) => ({
	...createRepository(db.message),
	async browse(userId: string, input: z.infer<typeof browseMessagesSchema>) {
		const { view, chatId, query, personId, from, before, kind, cursor } = input;
		const mediaTypes =
			kind === "photos"
				? (["IMAGE"] as const)
				: kind === "videos"
					? (["VIDEO"] as const)
					: kind === "media"
						? (["IMAGE", "VIDEO"] as const)
						: null;
		const where: Prisma.MessageWhereInput = {
			...readableMessages(userId),
			chatId,
			...(view === "saved" && { savedBy: { some: { userId } } }),
			...(personId && { sender: { userId: personId } }),
			...(query && { content: { contains: query, mode: "insensitive" } }),
			...((from || before) && { createdAt: { gte: from, lt: before } }),
			...(mediaTypes && {
				messageType: { in: [...mediaTypes] },
				MessageAttachment: { some: {} },
			}),
			...(kind === "links" && {
				OR: [
					{ content: { contains: "http://", mode: "insensitive" } },
					{ content: { contains: "https://", mode: "insensitive" } },
				],
			}),
		};
		const messages = await db.message.findMany({
			where,
			take: 31,
			...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			select: {
				id: true,
				chatId: true,
				createdAt: true,
				messageType: true,
				content: true,
				sender: { select: { user: { select: { id: true, name: true } } } },
				MessageAttachment: { select: { id: true, attachmentUrl: true } },
			},
		});
		const page = messages.slice(0, 30);
		return {
			messages: page,
			nextCursor: messages.length > 30 ? page.at(-1)?.id : null,
		};
	},
	async context(
		chatId: string,
		participantId: string,
		messageId: string,
		direction: "around" | "older" | "newer",
	) {
		const where = { chatId, ...visible(participantId) };
		const pivot = await db.message.findFirst({
			where:
				direction === "around"
					? { id: messageId, ...where }
					: { id: messageId, chatId },
			include,
		});
		if (
			!pivot ||
			(direction === "around" &&
				pivot.deletedBy.some((item) => item.deleteType === "EVERYONE"))
		)
			return null;
		const limit = 20;
		const side = (order: "asc" | "desc") => {
			const comparison = order === "asc" ? "gt" : "lt";
			return db.message.findMany({
				where: {
					...where,
					OR: [
						{ createdAt: { [comparison]: pivot.createdAt } },
						{ createdAt: pivot.createdAt, id: { [comparison]: pivot.id } },
					],
				},
				take: limit + 1,
				orderBy: [{ createdAt: order }, { id: order }],
				include,
			});
		};
		const [older, newer] = await Promise.all([
			direction === "newer" ? [] : side("desc"),
			direction === "older" ? [] : side("asc"),
		]);
		return {
			messages: [
				...older.slice(0, limit).reverse(),
				...(direction === "around" ? [pivot] : []),
				...newer.slice(0, limit),
			].map((message) => format(message, participantId)),
			hasOlder: older.length > limit,
			hasNewer: newer.length > limit,
		};
	},
	async getSavedStatus(userId: string, messageId: string) {
		return Boolean(
			await db.savedMessage.findFirst({
				where: { userId, messageId, message: readableMessages(userId) },
				select: { messageId: true },
			}),
		);
	},
	async setSaved(userId: string, messageId: string, saved: boolean) {
		if (!saved) {
			await db.savedMessage.deleteMany({ where: { userId, messageId } });
			return true;
		}
		return db.$transaction(async (tx) => {
			const found = await tx.message.findFirst({
				where: { id: messageId, ...readableMessages(userId) },
				select: { id: true },
			});
			if (!found) return false;
			await tx.savedMessage.createMany({
				data: { userId, messageId },
				skipDuplicates: true,
			});
			return true;
		});
	},

	getPins(chatId: string, participantId: string) {
		return db.pinnedMessage.findMany({
			where: {
				chatId,
				message: {
					deletedBy: {
						none: {
							OR: [
								{ deleteType: "EVERYONE" },
								{ deleteType: "SELF", chatParticipantId: participantId },
							],
						},
					},
				},
			},
			orderBy: { pinnedAt: "desc" },
			select: {
				messageId: true,
				pinnedById: true,
				pinnedAt: true,
				message: {
					select: {
						id: true,
						senderId: true,
						content: true,
						messageType: true,
						createdAt: true,
						MessageAttachment: {
							take: 1,
							select: { attachmentUrl: true },
						},
					},
				},
			},
		});
	},
	/** Pins or unpins a message. Returns "limit" when the conversation already has the maximum. */
	async setPin(
		messageId: string,
		chatId: string,
		participantId: string,
		pinned: boolean,
	) {
		if (!pinned) {
			await db.pinnedMessage.deleteMany({ where: { messageId, chatId } });
			return "unpinned" as const;
		}
		return db.$transaction(
			async (tx) => {
				const existing = await tx.pinnedMessage.findUnique({
					where: { messageId },
				});
				if (existing) return "pinned" as const;
				if (
					(await tx.pinnedMessage.count({ where: { chatId } })) >=
					MAX_PINS_PER_CHAT
				)
					return "limit" as const;
				await tx.pinnedMessage.create({
					data: { messageId, chatId, pinnedById: participantId },
				});
				return "pinned" as const;
			},
			{ isolationLevel: "Serializable" },
		);
	},
	/** Photos, stickers and longer notes from these days, in conversations the person can still read. */
	async getMemories(userId: string, ranges: { from: Date; to: Date }[]) {
		return Promise.all(
			ranges.map(({ from, to }) =>
				db.message.findMany({
					where: {
						createdAt: { gte: from, lt: to },
						messageType: { in: ["TEXT", "IMAGE", "STICKER"] },
						chat: {
							chatParticipants: { some: { userId, removedAt: null } },
						},
						deletedBy: {
							none: {
								OR: [
									{ deleteType: "EVERYONE" },
									{ deleteType: "SELF", chatParticipant: { userId } },
								],
							},
						},
						OR: [
							{ messageType: { in: ["IMAGE", "STICKER"] } },
							{ content: { not: null } },
						],
					},
					orderBy: [{ createdAt: "asc" }, { id: "asc" }],
					take: 200,
					select: {
						id: true,
						chatId: true,
						content: true,
						messageType: true,
						createdAt: true,
						sender: { select: { userId: true } },
						reacts: { select: { emoji: true } },
						MessageAttachment: {
							take: 1,
							select: { attachmentUrl: true },
						},
					},
				}),
			),
		);
	},
	async getMessagesByChatId(
		chatId: string,
		participantId: string,
		cursor: string | null = null,
		limit = 20,
	) {
		const messages = await db.message.findMany({
			where: { chatId, ...visible(participantId) },
			take: limit + 1,
			skip: cursor ? 1 : 0,
			cursor: cursor ? { id: cursor } : undefined,
			include,
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
		});
		const hasMore = messages.length > limit;
		const page = messages.slice(0, limit);
		return {
			messages: page.map((item) => format(item, participantId)).reverse(),
			nextCursor: hasMore ? page.at(-1)?.id : null,
			hasMore,
		};
	},
	getParticipant(chatId: string, userId: string) {
		return db.chatParticipant.findUnique({
			where: { userId_chatId: { userId, chatId } },
		});
	},
	findByClientId(senderId: string, clientMessageId: string) {
		return db.message.findUnique({
			where: { senderId_clientMessageId: { senderId, clientMessageId } },
			include,
		});
	},
	async validReply(messageId: string, chatId: string, participantId: string) {
		return db.message.findFirst({
			where: {
				id: messageId,
				chatId,
				...visible(participantId),
				NOT: { deletedBy: { some: { deleteType: "EVERYONE" } } },
			},
			select: { id: true },
		});
	},
	async createIdempotent(data: {
		chatId: string;
		senderId: string;
		content: string | null;
		messageType:
			| "TEXT"
			| "IMAGE"
			| "VIDEO"
			| "AUDIO"
			| "STICKER"
			| "LOCATION"
			| "SYSTEM";
		clientMessageId: string;
		replyToId?: string;
		attachmentUrl?: string;
		voice?: VoiceShape;
	}) {
		const { attachmentUrl, voice, ...fields } = data;
		const where = {
			senderId_clientMessageId: {
				senderId: data.senderId,
				clientMessageId: data.clientMessageId,
			},
		};
		try {
			const message = await db.message.create({
				data: {
					...fields,
					messageStatus: "SENT",
					...(attachmentUrl
						? { MessageAttachment: { create: { attachmentUrl, ...voice } } }
						: {}),
				},
				include,
			});
			return { message, created: true };
		} catch (error) {
			if (
				(error as { code?: string; cause?: { code?: string } }).code !==
					"P2002" &&
				(error as { cause?: { code?: string } }).cause?.code !== "P2002"
			)
				throw error;
			return {
				message: await db.message.findUniqueOrThrow({ where, include }),
				created: false,
			};
		}
	},
	async sync(
		chatId: string,
		participantId: string,
		since: string,
		cursor?: string,
	) {
		const messages = await db.message.findMany({
			where: { chatId, createdAt: { gte: new Date(since) } },
			include,
			orderBy: [{ createdAt: "asc" }, { id: "asc" }],
			take: 101,
			...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
		});
		return {
			messages: messages
				.slice(0, 100)
				.map((item) => format(item, participantId)),
			nextCursor: messages.length > 100 ? messages[99]?.id : null,
		};
	},
	async search(
		chatId: string,
		participantId: string,
		query: string,
		cursor?: string,
	) {
		const messages = await db.message.findMany({
			where: {
				chatId,
				...visible(participantId),
				deletedBy: {
					none: {
						OR: [
							{ deleteType: "EVERYONE" },
							{ chatParticipantId: participantId, deleteType: "SELF" },
						],
					},
				},
				content: { contains: query, mode: "insensitive" },
			},
			include,
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			take: 21,
			...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
		});
		return {
			messages: messages
				.slice(0, 20)
				.map((item) => format(item, participantId)),
			nextCursor: messages.length > 20 ? messages[19]?.id : null,
		};
	},
	async edit(messageId: string, userId: string, content: string) {
		return db.$transaction(async (tx) => {
			const updated = await tx.message.updateMany({
				where: {
					id: messageId,
					sender: { userId },
					messageType: { not: "CALL" },
					deletedBy: { none: { deleteType: "EVERYONE" } },
				},
				data: { content, editedAt: new Date() },
			});
			return updated.count
				? tx.message.findUniqueOrThrow({ where: { id: messageId }, include })
				: null;
		});
	},
	async hide(messageId: string, participantId: string, chatId: string) {
		const message = await db.message.findFirst({
			where: { id: messageId, chatId },
			select: { id: true },
		});
		if (!message) return null;
		return db.messageDelete.upsert({
			where: {
				chatParticipantId_messageId: {
					chatParticipantId: participantId,
					messageId,
				},
			},
			create: {
				chatParticipantId: participantId,
				messageId,
				deleteType: "SELF",
			},
			update: {},
		});
	},
	async unsend(messageId: string, userId: string) {
		return db.$transaction(async (tx) => {
			const message = await tx.message.findFirst({
				where: { id: messageId, sender: { userId } },
				include: { MessageAttachment: true },
			});
			if (!message) return null;
			const objectKeys = message.MessageAttachment.flatMap(({ objectKey }) =>
				objectKey ? [objectKey] : [],
			);
			if (objectKeys.length) {
				await tx.directVideoUpload.updateMany({
					where: { objectKey: { in: objectKeys } },
					// Keep the cleanup row long enough for any signed Cloudinary upload to expire.
					data: {
						expiresAt: new Date(Date.now() + 65 * 60_000),
						cancelledAt: new Date(),
					},
				});
			}
			await tx.messageAttachment.deleteMany({ where: { messageId } });
			await tx.react.deleteMany({ where: { messageId } });
			await tx.pinnedMessage.deleteMany({ where: { messageId } });
			if (message.messageType === "DRAWING")
				await tx.drawingRound.deleteMany({ where: { messageId } });
			await tx.messageDelete.upsert({
				where: {
					chatParticipantId_messageId: {
						chatParticipantId: message.senderId,
						messageId,
					},
				},
				create: {
					chatParticipantId: message.senderId,
					messageId,
					deleteType: "EVERYONE",
				},
				update: { deleteType: "EVERYONE" },
			});
			const removed = await tx.message.update({
				where: { id: messageId },
				data: { content: null },
				include,
			});
			return {
				message: removed,
				attachmentUrls: message.MessageAttachment.filter(
					(attachment) => !attachment.objectKey,
				).map((attachment) => attachment.attachmentUrl),
				directObjectKeys: objectKeys,
			};
		});
	},
	getReactionContext(messageId: string, userId: string) {
		return db.message.findFirst({
			where: {
				id: messageId,
				deletedBy: {
					none: {
						OR: [
							{ deleteType: "EVERYONE" },
							{ deleteType: "SELF", chatParticipant: { userId } },
						],
					},
				},
				chat: { chatParticipants: { some: { userId } } },
			},
			select: {
				chatId: true,
				chat: {
					select: {
						chatParticipants: { where: { userId }, select: { id: true } },
					},
				},
			},
		});
	},
	async setReaction(
		messageId: string,
		reactedById: string,
		emoji: string | null,
	) {
		if (emoji === null) {
			await db.react.deleteMany({ where: { messageId, reactedById } });
			return null;
		}
		return db.react.upsert({
			where: { reactedById_messageId: { reactedById, messageId } },
			create: { messageId, reactedById, emoji },
			update: { emoji },
		});
	},
	async markDelivered(chatIds: string[], participantUserId: string) {
		if (!chatIds.length) return [];
		return db.$transaction(async (tx) => {
			const pending = await tx.message.findMany({
				where: {
					chatId: { in: chatIds },
					messageStatus: "SENT",
					sender: { userId: { not: participantUserId } },
					chat: { chatParticipants: { some: { userId: participantUserId } } },
				},
				select: { id: true, chatId: true },
			});
			if (!pending.length) return [];
			await tx.message.updateMany({
				where: { id: { in: pending.map((m) => m.id) }, messageStatus: "SENT" },
				data: { messageStatus: "DELIVERED", deliveredAt: new Date() },
			});
			return pending;
		});
	},
	async markMessageDelivered(messageId: string) {
		const updated = await db.message.updateMany({
			where: { id: messageId, messageStatus: "SENT" },
			data: { messageStatus: "DELIVERED", deliveredAt: new Date() },
		});
		return updated.count > 0;
	},
	async markChatAsSeen(chatId: string, participantId: string) {
		return db.$transaction(async (tx) => {
			const unread = await tx.message.findMany({
				where: {
					chatId,
					senderId: { not: participantId },
					deletedBy: {
						none: {
							OR: [
								{ deleteType: "EVERYONE" },
								{ deleteType: "SELF", chatParticipantId: participantId },
							],
						},
					},
					seenBy: { none: { chatParticipantId: participantId } },
				},
				select: { id: true },
			});
			if (!unread.length) return [];
			await tx.messageSeen.createMany({
				data: unread.map(({ id }) => ({
					messageId: id,
					chatParticipantId: participantId,
				})),
				skipDuplicates: true,
			});
			return tx.messageSeen.findMany({
				where: {
					messageId: { in: unread.map(({ id }) => id) },
					chatParticipantId: participantId,
				},
			});
		});
	},
	async createManyMessageSeen(
		messageIds: string[],
		chatParticipantId: string,
		chatId: string,
	) {
		const ids = [...new Set(messageIds)];
		const valid = await db.message.findMany({
			where: {
				id: { in: ids },
				chatId,
				senderId: { not: chatParticipantId },
				...visible(chatParticipantId),
			},
			select: { id: true },
		});
		if (valid.length !== ids.length) return null;
		await db.messageSeen.createMany({
			data: ids.map((messageId) => ({ messageId, chatParticipantId })),
			skipDuplicates: true,
		});
		return db.messageSeen.findMany({
			where: { messageId: { in: ids }, chatParticipantId },
		});
	},
});
