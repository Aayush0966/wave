import type { PrismaClient } from "@prisma/client";

export const createScheduleRepository = (db: PrismaClient) => ({
	create(data: {
		chatId: string;
		senderId: string;
		content: string;
		clientMessageId: string;
		sendAt: Date;
	}) {
		return db.scheduledMessage.upsert({
			where: { clientMessageId: data.clientMessageId },
			create: data,
			update: {},
		});
	},
	listForSender(chatId: string, senderId: string) {
		return db.scheduledMessage.findMany({
			where: { chatId, senderId },
			orderBy: { sendAt: "asc" },
		});
	},
	countForSender(chatId: string, senderId: string) {
		return db.scheduledMessage.count({ where: { chatId, senderId } });
	},
	/** The scheduled message, only when this person is the one who scheduled it. */
	async findForUser(id: string, userId: string) {
		const scheduled = await db.scheduledMessage.findUnique({ where: { id } });
		if (!scheduled) return null;
		const sender = await db.chatParticipant.findFirst({
			where: { id: scheduled.senderId, chatId: scheduled.chatId, userId },
			select: { id: true },
		});
		return sender ? scheduled : null;
	},
	async update(
		id: string,
		senderId: string,
		data: { content?: string; sendAt?: Date },
	) {
		const updated = await db.scheduledMessage.updateMany({
			where: { id, senderId },
			data,
		});
		return updated.count
			? db.scheduledMessage.findUnique({ where: { id } })
			: null;
	},
	async remove(id: string, senderId?: string) {
		const removed = await db.scheduledMessage.deleteMany({
			where: { id, ...(senderId && { senderId }) },
		});
		return removed.count > 0;
	},
	/** Messages whose time has come, oldest first. */
	due(filter: { chatIds?: string[]; userId?: string; ids?: string[] }) {
		return db.scheduledMessage.findMany({
			where: {
				sendAt: { lte: new Date() },
				...(filter.ids && { id: { in: filter.ids } }),
				...(filter.chatIds && { chatId: { in: filter.chatIds } }),
				...(filter.userId && {
					chat: { chatParticipants: { some: { userId: filter.userId } } },
				}),
			},
			orderBy: { sendAt: "asc" },
			take: 50,
		});
	},
});
