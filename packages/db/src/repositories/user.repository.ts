import type { PrismaClient } from "@prisma/client";
import {
	type ActiveState,
	type ClientKind,
	PRESENCE_FRESH_MS,
} from "../schemas/together.schemas";
import CreateRepository from "./base.repository";

export const publicProfile = {
	id: true,
	name: true,
	username: true,
	image: true,
	createdAt: true,
} as const;

export const CreateUserRepository = (db: PrismaClient) => {
	return {
		...CreateRepository(db.user),
		getCurrentProfile: (userId: string) =>
			db.user.findUnique({
				where: { id: userId },
				select: {
					id: true,
					name: true,
					username: true,
					email: true,
					image: true,
					showLastSeen: true,
				},
			}),
		getPublicProfile: (userId: string) =>
			db.user.findUnique({ where: { id: userId }, select: publicProfile }),
		getByUsername: (username: string) => {
			return db.user.findMany({
				where: { username: { contains: username, mode: "insensitive" } },
				select: {
					id: true,
					name: true,
					username: true,
					image: true,
				},
				orderBy: { username: "asc" },
				take: 25,
			});
		},
		/** Nicknames the owner gave to each of the given people. */
		async nicknamesFor(ownerId: string, targetIds: string[]) {
			if (!targetIds.length) return new Map<string, string>();
			const rows = await db.nickname.findMany({
				where: { ownerId, targetId: { in: targetIds } },
				select: { targetId: true, nickname: true },
			});
			return new Map(rows.map((row) => [row.targetId, row.nickname]));
		},
		setNickname: async (
			ownerId: string,
			targetId: string,
			nickname: string | null,
		) => {
			if (!nickname) {
				await db.nickname.deleteMany({ where: { ownerId, targetId } });
				return null;
			}
			const saved = await db.nickname.upsert({
				where: { ownerId_targetId: { ownerId, targetId } },
				create: { ownerId, targetId, nickname },
				update: { nickname },
			});
			return saved.nickname;
		},
		/** Records that the person is using Wave right now. Returns the previous state so callers announce only changes. */
		heartbeat: (
			userId: string,
			data: { state: ActiveState; client: ClientKind; timeZone?: string },
		) =>
			db.$transaction(async (tx) => {
				// Record transitions against the last committed heartbeat, including when tabs report together.
				const [previous] = await tx.$queryRaw<
					{
						activeState: string | null;
						lastClient: string | null;
						lastSeenAt: Date | null;
						onlineSince: Date | null;
						showLastSeen: boolean;
					}[]
				>`
				SELECT "activeState", "lastClient", "lastSeenAt", "onlineSince", "showLastSeen"
				FROM "user" WHERE "_id" = ${userId} FOR UPDATE
			`;
				const now = new Date();
				const reconnected =
					!previous?.lastSeenAt ||
					now.getTime() - previous.lastSeenAt.getTime() >= PRESENCE_FRESH_MS;
				const transitioned =
					reconnected || previous?.activeState !== data.state;
				await tx.user.update({
					where: { id: userId },
					data: {
						lastSeenAt: now,
						activeState: data.state,
						lastClient: data.client,
						...((reconnected || !previous?.onlineSince) && {
							onlineSince: now,
						}),
						...(transitioned &&
							data.state === "active" && { lastOpenedAt: now }),
						...(transitioned &&
							data.state === "background" && { lastBackgroundAt: now }),
						...(data.state === "active" && { lastActiveAt: now }),
						...(data.timeZone && { timeZone: data.timeZone }),
					},
				});
				return { previous, at: now };
			}),
		presenceOf: (userId: string) =>
			db.user.findUnique({
				where: { id: userId },
				select: {
					id: true,
					lastSeenAt: true,
					lastActiveAt: true,
					onlineSince: true,
					lastOpenedAt: true,
					lastBackgroundAt: true,
					activeState: true,
					lastClient: true,
					timeZone: true,
					showLastSeen: true,
				},
			}),
		setShowLastSeen: (userId: string, showLastSeen: boolean) =>
			db.user.update({
				where: { id: userId },
				data: { showLastSeen },
				select: { showLastSeen: true },
			}),
	};
};
