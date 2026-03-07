import type { PrismaClient } from "@prisma/client";

const visibleTo = (userId: string) => ({
	chat: { chatParticipants: { some: { userId } } },
	deletedBy: {
		none: {
			OR: [
				{ deleteType: "EVERYONE" as const },
				{ deleteType: "SELF" as const, chatParticipant: { userId } },
			],
		},
	},
});

export const createStickerRepository = (db: PrismaClient) => ({
	list(ownerId: string) {
		return db.sticker.findMany({
			where: { ownerId },
			orderBy: { createdAt: "desc" },
			select: { id: true, imageUrl: true, createdAt: true },
		});
	},
	count(ownerId: string) {
		return db.sticker.count({ where: { ownerId } });
	},
	getOwned(id: string, ownerId: string) {
		return db.sticker.findFirst({ where: { id, ownerId } });
	},
	save(ownerId: string, imageUrl: string) {
		return db.sticker.upsert({
			where: { ownerId_imageUrl: { ownerId, imageUrl } },
			create: { ownerId, imageUrl },
			update: {},
			select: { id: true, imageUrl: true, createdAt: true },
		});
	},
	async remove(id: string, ownerId: string) {
		const sticker = await db.sticker.findFirst({ where: { id, ownerId } });
		if (!sticker) return null;
		await db.sticker.delete({ where: { id } });
		return sticker;
	},
	/** Whether a sticker image is still in someone's library or in any message. */
	async isReferenced(imageUrl: string) {
		const [sticker, attachment] = await Promise.all([
			db.sticker.findFirst({ where: { imageUrl }, select: { id: true } }),
			db.messageAttachment.findFirst({
				where: { attachmentUrl: imageUrl },
				select: { id: true },
			}),
		]);
		return !!(sticker || attachment);
	},
	/** Owners see their library; anyone else needs the sticker in a message they can read. */
	async canView(imageUrl: string, userId: string) {
		const [owned, attachment] = await Promise.all([
			db.sticker.findFirst({
				where: { imageUrl, ownerId: userId },
				select: { id: true },
			}),
			db.messageAttachment.findFirst({
				where: { attachmentUrl: imageUrl, message: visibleTo(userId) },
				select: { id: true },
			}),
		]);
		return !!(owned || attachment);
	},
	/** A sticker someone received can be saved only if they can see the message it came in. */
	findSendableAttachment(messageId: string, userId: string) {
		return db.messageAttachment.findFirst({
			where: {
				messageId,
				message: { ...visibleTo(userId), messageType: "STICKER" },
			},
			select: { attachmentUrl: true },
		});
	},
});
