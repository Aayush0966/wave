import type { PrismaClient } from "@prisma/client";
import type { MomentKind } from "../schemas/together.schemas";

export const createMomentRepository = (db: PrismaClient) => ({
	list(chatId: string) {
		return db.chatMoment.findMany({
			where: { chatId },
			orderBy: [{ kind: "asc" }, { date: "asc" }],
		});
	},
	count(chatId: string) {
		return db.chatMoment.count({ where: { chatId } });
	},
	findInChat(id: string, chatId: string) {
		return db.chatMoment.findFirst({ where: { id, chatId } });
	},
	findById(id: string) {
		return db.chatMoment.findUnique({ where: { id } });
	},
	async save(data: {
		id?: string;
		chatId: string;
		kind: MomentKind;
		title: string;
		emoji: string;
		date: Date;
		createdById: string;
	}) {
		const { id, createdById, chatId, ...fields } = data;
		if (id) {
			const updated = await db.chatMoment.updateMany({
				where: { id, chatId },
				data: fields,
			});
			return updated.count
				? db.chatMoment.findUniqueOrThrow({ where: { id } })
				: null;
		}
		// A conversation has one "together since" date; saving another replaces it.
		if (fields.kind === "anniversary") {
			const existing = await db.chatMoment.findFirst({
				where: { chatId, kind: "anniversary" },
				select: { id: true },
			});
			if (existing)
				return db.chatMoment.update({
					where: { id: existing.id },
					data: fields,
				});
		}
		return db.chatMoment.create({ data: { ...fields, chatId, createdById } });
	},
	remove(id: string) {
		return db.chatMoment.delete({ where: { id } });
	},
});
