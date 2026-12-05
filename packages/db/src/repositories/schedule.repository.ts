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
	findForUser(id: string, userId: string) {
		return db.scheduledMessage.findFirst({
			where: {
				id,
				chat: { chatParticipants: { some: { userId } } },
			},
		});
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
