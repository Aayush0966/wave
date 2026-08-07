import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import {
	locationUri,
	MAX_PLACES_PER_CHAT,
	metersBetween,
	placeForFix,
	prisma,
	removePlaceSchema,
	savePlaceSchema,
	sendLocationSchema,
} from "@wave/db";
import { timelineDay } from "@wave/db/schemas/location-timeline";
import { after } from "next/server";
import { z } from "zod";
import { requireChatCanSend, requireChatParticipant } from "../chat-access";
import { broadcast, chatChannel } from "../chat-events";
import {
	recordingDay,
	shouldRecordPoint,
	validTimelineTimeZone,
} from "../location-history";
import { announceMessage, sendLocationAlert } from "../message-notifications";
import { protectedProcedure, publicProcedure, router } from "../trpc";

const chat = z.object({ chatId: z.string().min(1) });
// The installation keeps the upload key in its keychain. Store only its digest.
const device = z.object({
	uploadKey: z
		.uuid()
		.transform((key) => createHash("sha256").update(key).digest("hex")),
});
const coordinates = z.object({
	latitude: z.number().min(-90).max(90),
	longitude: z.number().min(-180).max(180),
	// Older app versions send no accuracy; it stays unknown rather than guessed.
	accuracy: z.number().min(0).max(100_000).nullable().optional(),
	speed: z.number().min(0).max(150).nullable().optional(),
	heading: z.number().min(0).max(360).nullable().optional(),
});
const point = coordinates.extend({
	sampledAt: z.iso
		.datetime()
		.transform((value) => new Date(value))
		.refine(
			(date) => date.getTime() <= Date.now() + 60_000,
			"Invalid sample time",
		),
});
const foregroundPoint = coordinates.extend({
	// Use the fix's age so a skewed phone clock can't block foreground sharing.
	sampleAgeMs: z.number().int().min(0).max(120_000),
});
function foregroundSample({
	sampleAgeMs,
	...fix
}: z.infer<typeof foregroundPoint>) {
	return { ...fix, sampledAt: new Date(Date.now() - sampleAgeMs) };
}

/**
 * A precise fix is kept over a much blurrier one for this long, unless the blurry one
 * proves they moved. Background phones often fall back to cell-tower fixes (±2 km)
 * indoors; those mustn't smear a good GPS pin.
 */
const KEEP_PRECISE_MS = 10 * 60_000;
const blurrier = (next?: number | null, current?: number | null) =>
	next != null && current != null && next > Math.max(current * 3, current + 50);
const active = () => ({
	OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
});

async function recipient(
	db: Pick<typeof prisma, "chatParticipant" | "userBlock">,
	chatId: string,
	userId: string,
) {
	const members = await db.chatParticipant.findMany({
		where: { chatId, chat: { deletedAt: null } },
		select: { userId: true },
	});
	const other = members.find((member) => member.userId !== userId);
	if (
		members.length !== 2 ||
		!other ||
		!members.some((m) => m.userId === userId)
	)
		throw new TRPCError({ code: "NOT_FOUND" });
	const blocked = await db.userBlock.findFirst({
		where: {
			OR: [
				{ blockerId: userId, blockedId: other.userId },
				{ blockerId: other.userId, blockedId: userId },
			],
		},
	});
	if (blocked)
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Location sharing is unavailable in this conversation.",
		});
	return other.userId;
}

// Clamp to the last day of the target month (e.g. January 31 to February 28).
export function oneMonthFrom(now: Date) {
	const end = new Date(now);
	end.setUTCMonth(end.getUTCMonth() + 2, 0);
	end.setUTCDate(Math.min(now.getUTCDate(), end.getUTCDate()));
	return end;
}

async function publishLocation(
	uploadKey: string,
	sample: z.infer<typeof point>,
	scope: { ownerId?: string; chatId?: string } = {},
) {
	const shares = await prisma.liveLocation.findMany({
		where: { deviceKeyHash: uploadKey, ...scope, ...active() },
		select: {
			chatId: true,
			ownerId: true,
			recipientId: true,
			accuracy: true,
			sampledAt: true,
			placeId: true,
			latitude: true,
			longitude: true,
			timelineTimeZone: true,
		},
	});
	if (!shares.length) return [];
	const changes: (() => Promise<unknown>)[] = [];
	for (const share of shares) {
		if (share.sampledAt >= sample.sampledAt) continue;
		// GPS can briefly fall back to a coarse network fix; don't let it replace a precise one.
		// The blurry fix only wins once it shows they've left the precise spot.
		if (
			blurrier(sample.accuracy, share.accuracy) &&
			sample.sampledAt.getTime() - share.sampledAt.getTime() <
				KEEP_PRECISE_MS &&
			(share.latitude == null ||
				share.longitude == null ||
				metersBetween(
					{ latitude: share.latitude, longitude: share.longitude },
					sample,
				) <=
					(sample.accuracy ?? 0) + (share.accuracy ?? 0))
		)
			continue;
		const places = await prisma.chatPlace.findMany({
			where: { chatId: share.chatId },
		});
		const placeId = placeForFix(
			places,
			{ ...sample, accuracy: sample.accuracy ?? null },
			share.placeId,
		);
		const update = {
			where: {
				chatId: share.chatId,
				ownerId: share.ownerId,
				deviceKeyHash: uploadKey,
				...active(),
				sampledAt: { lt: sample.sampledAt },
			},
			data: { ...sample, accuracy: sample.accuracy ?? null, placeId },
		};
		const updated = share.timelineTimeZone
			? await prisma.$transaction(async (tx) => {
					const updated = await tx.liveLocation.updateMany(update);
					if (!updated.count) return updated;
					// The live row is locked by the update, so revocation and a write cannot cross.
					const key = { chatId: share.chatId, ownerId: share.ownerId };
					const consent = await tx.liveLocation.findUnique({
						where: { chatId_ownerId: key },
						select: { timelineTimeZone: true, timelineStartedAt: true },
					});
					const { timelineTimeZone: zone, timelineStartedAt: started } =
						consent ?? {};
					if (!zone || !started || !shouldRecordPoint(sample, null))
						return updated;
					const day = recordingDay(zone, started, sample.sampledAt, new Date());
					if (!day) return updated;
					const last = await tx.liveLocationPoint.findFirst({
						where: { ...key, day },
						orderBy: { sampledAt: "desc" },
					});
					if (shouldRecordPoint(sample, last)) {
						if (!last)
							await tx.liveLocationPoint.deleteMany({
								where: { ...key, day: { not: day } },
							});
						await tx.liveLocationPoint.create({
							data: {
								...key,
								day,
								sampledAt: sample.sampledAt,
								latitude: sample.latitude,
								longitude: sample.longitude,
							},
						});
					}
					return updated;
				})
			: await prisma.liveLocation.updateMany(update);
		if (!updated.count) continue;
		const arrived = placeId && placeId !== share.placeId ? placeId : null;
		const left =
			share.placeId && share.placeId !== placeId ? share.placeId : null;
		changes.push(() =>
			broadcast(chatChannel(share.chatId), "location-updated", {
				ownerId: share.ownerId,
				placeId,
				arrived,
				left,
			}),
		);
		for (const [id, kind] of [
			[left, "left"],
			[arrived, "arrived"],
		] as const) {
			const place = id ? places.find((item) => item.id === id) : undefined;
			if (place?.alerts)
				changes.push(() =>
					sendLocationAlert({
						chatId: share.chatId,
						ownerId: share.ownerId,
						recipientId: share.recipientId,
						body:
							kind === "arrived"
								? `${place.emoji} Arrived at ${place.name}`
								: `Left ${place.name}`,
					}),
				);
		}
	}
	if (changes.length)
		after(() => Promise.allSettled(changes.map((change) => change())));
	return shares.map(({ chatId }) => chatId);
}

export const location = router({
	status: protectedProcedure
		.input(chat)
		.query(async ({ input: { chatId }, ctx }) => {
			const userId = ctx.session.user.id;
			const peer = await recipient(prisma, chatId, userId);
			const shares = await prisma.liveLocation.findMany({
				where: {
					chatId,
					...active(),
					AND: [
						{
							OR: [
								{ ownerId: userId, recipientId: peer },
								{ ownerId: peer, recipientId: userId },
							],
						},
					],
				},
				select: {
					ownerId: true,
					expiresAt: true,
					latitude: true,
					longitude: true,
					sampledAt: true,
					accuracy: true,
					speed: true,
					heading: true,
					placeId: true,
				},
			});
			return {
				own: shares.find((s) => s.ownerId === userId) ?? null,
				peer: shares.find((s) => s.ownerId === peer) ?? null,
			};
		}),
	today: protectedProcedure
		.input(chat)
		.query(async ({ input: { chatId }, ctx }) => {
			const userId = ctx.session.user.id;
			const peerId = await recipient(prisma, chatId, userId);
			const shares = await prisma.liveLocation.findMany({
				where: {
					chatId,
					...active(),
					timelineTimeZone: { not: null },
					AND: [
						{
							OR: [
								{ ownerId: userId, recipientId: peerId },
								{ ownerId: peerId, recipientId: userId },
							],
						},
					],
				},
				select: {
					ownerId: true,
					timelineTimeZone: true,
					timelineStartedAt: true,
				},
			});
			const read = async (ownerId: string, recipientId: string) => {
				const grant = shares.find((share) => share.ownerId === ownerId);
				const timeZone = grant?.timelineTimeZone;
				const started = grant?.timelineStartedAt;
				if (!timeZone || !started) return null;
				const now = new Date();
				const day = timelineDay(timeZone, now);
				const points = await prisma.liveLocationPoint.findMany({
					where: {
						chatId,
						ownerId,
						day,
						sampledAt: { gte: started, lte: now },
						share: {
							recipientId,
							timelineTimeZone: timeZone,
							timelineStartedAt: started,
							...active(),
						},
					},
					select: { sampledAt: true, latitude: true, longitude: true },
					orderBy: { sampledAt: "asc" },
				});
				return { day, timeZone, points };
			};
			const [own, peer] = await Promise.all([
				read(userId, peerId),
				read(peerId, userId),
			]);
			return { own, peer };
		}),
	setTimeline: protectedProcedure
		.input(
			chat.extend({
				timeZone: z
					.string()
					.min(1)
					.max(100)
					.refine(validTimelineTimeZone)
					.nullable(),
			}),
		)
		.mutation(async ({ ctx, input: { chatId, timeZone } }) => {
			const ownerId = ctx.session.user.id;
			const changed = await prisma.$transaction(async (tx) => {
				const recipientId = await recipient(tx, chatId, ownerId);
				const own = { chatId, ownerId };
				const result = await tx.liveLocation.updateMany({
					where: {
						...own,
						recipientId,
						...active(),
						timelineTimeZone: timeZone === null ? { not: null } : null,
					},
					data: {
						timelineTimeZone: timeZone,
						timelineStartedAt: timeZone === null ? null : new Date(),
					},
				});
				if (result.count) await tx.liveLocationPoint.deleteMany({ where: own });
				return !!result.count;
			});
			if (changed)
				after(() =>
					broadcast(chatChannel(chatId), "location-updated", { ownerId }),
				);
			return changed;
		}),
	start: protectedProcedure
		.input(
			chat
				.extend(device.shape)
				.extend(point.shape)
				.extend({
					duration: z.enum(["month", "forever"]),
				}),
		)
		.mutation(async ({ ctx, input }) => {
			const ownerId = ctx.session.user.id;
			const { chatId, duration, uploadKey, ...sample } = input;
			await prisma.$transaction(
				async (tx) => {
					const recipientId = await recipient(tx, chatId, ownerId);
					const data = {
						recipientId,
						deviceKeyHash: uploadKey,
						...sample,
						expiresAt: duration === "month" ? oneMonthFrom(new Date()) : null,
					};
					await tx.liveLocation.upsert({
						where: { chatId_ownerId: { chatId, ownerId } },
						create: { chatId, ownerId, ...data },
						update: {
							...data,
							timelineTimeZone: null,
							timelineStartedAt: null,
						},
					});
					await tx.liveLocationPoint.deleteMany({ where: { chatId, ownerId } });
				},
				{ isolationLevel: "Serializable" },
			);
		}),
	stop: protectedProcedure.input(chat).mutation(async ({ ctx, input }) => {
		const ownerId = ctx.session.user.id;
		const deleted = await prisma.liveLocation.deleteMany({
			where: { ...input, ownerId },
		});
		if (deleted.count)
			after(() =>
				broadcast(chatChannel(input.chatId), "location-updated", { ownerId }),
			);
	}),
	deviceActive: protectedProcedure.input(device).mutation(
		async ({ ctx, input }) =>
			!!(await prisma.liveLocation.findFirst({
				where: {
					deviceKeyHash: input.uploadKey,
					ownerId: ctx.session.user.id,
					...active(),
				},
				select: { chatId: true },
			})),
	),
	stopDevice: protectedProcedure
		.input(device)
		.mutation(async ({ ctx, input }) => {
			await prisma.liveLocation.deleteMany({
				where: { deviceKeyHash: input.uploadKey, ownerId: ctx.session.user.id },
			});
		}),
	// Background access is limited to existing grants for this device key.
	publish: publicProcedure
		.input(device.extend(point.shape))
		.mutation(
			async ({ input: { uploadKey, ...sample } }) =>
				(await publishLocation(uploadKey, sample)).length > 0,
		),
	refresh: protectedProcedure
		.input(
			device
				.extend(foregroundPoint.shape)
				.extend({ chatId: chat.shape.chatId.optional() }),
		)
		.mutation(async ({ ctx, input: { chatId, uploadKey, ...sample } }) =>
			publishLocation(uploadKey, foregroundSample(sample), {
				ownerId: ctx.session.user.id,
				chatId,
			}),
		),
	resume: protectedProcedure
		.input(chat.extend(device.shape).extend(foregroundPoint.shape))
		.mutation(async ({ ctx, input: { chatId, uploadKey, ...fix } }) => {
			const ownerId = ctx.session.user.id;
			const recipientId = await recipient(prisma, chatId, ownerId);
			const sample = foregroundSample(fix);
			const updated = await prisma.$transaction(async (tx) => {
				const sameDevice = await tx.liveLocation.updateMany({
					where: {
						chatId,
						ownerId,
						recipientId,
						...active(),
						deviceKeyHash: uploadKey,
					},
					data: { ...sample, accuracy: sample.accuracy ?? null, placeId: null },
				});
				if (sameDevice.count) return sameDevice;
				const transferred = await tx.liveLocation.updateMany({
					where: { chatId, ownerId, recipientId, ...active() },
					data: {
						deviceKeyHash: uploadKey,
						...sample,
						accuracy: sample.accuracy ?? null,
						placeId: null,
						timelineTimeZone: null,
						timelineStartedAt: null,
					},
				});
				if (transferred.count)
					await tx.liveLocationPoint.deleteMany({ where: { chatId, ownerId } });
				return transferred;
			});
			if (!updated.count) return false;
			after(() =>
				broadcast(chatChannel(chatId), "location-updated", {
					ownerId,
					placeId: null,
					arrived: null,
					left: null,
				}),
			);
			return true;
		}),
	places: protectedProcedure.input(chat).query(async ({ input, ctx }) => {
		await requireChatParticipant(ctx, input.chatId);
		return prisma.chatPlace.findMany({
			where: { chatId: input.chatId },
			orderBy: { createdAt: "asc" },
		});
	}),
	savePlace: protectedProcedure
		.input(savePlaceSchema)
		.mutation(async ({ input, ctx }) => {
			await requireChatParticipant(ctx, input.chatId);
			const { id, chatId, ...data } = input;
			let saved: { id: string } | null;
			if (id) {
				const result = await prisma.chatPlace.updateMany({
					where: { id, chatId },
					data,
				});
				saved = result.count ? { id } : null;
			} else {
				if (
					(await prisma.chatPlace.count({ where: { chatId } })) >=
					MAX_PLACES_PER_CHAT
				)
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: `A conversation can keep up to ${MAX_PLACES_PER_CHAT} places.`,
					});
				saved = await prisma.chatPlace.create({
					data: { ...data, chatId, createdById: ctx.session.user.id },
					select: { id: true },
				});
			}
			if (!saved) throw new TRPCError({ code: "NOT_FOUND" });
			after(() => broadcast(chatChannel(chatId), "places-updated", { chatId }));
			return saved;
		}),
	removePlace: protectedProcedure
		.input(removePlaceSchema)
		.mutation(async ({ input, ctx }) => {
			const place = await prisma.chatPlace.findUnique({
				where: { id: input.id },
				select: { chatId: true },
			});
			if (!place) throw new TRPCError({ code: "NOT_FOUND" });
			await requireChatParticipant(ctx, place.chatId);
			await prisma.$transaction([
				prisma.liveLocation.updateMany({
					where: { placeId: input.id },
					data: { placeId: null },
				}),
				prisma.chatPlace.delete({ where: { id: input.id } }),
			]);
			after(() =>
				broadcast(chatChannel(place.chatId), "places-updated", {
					chatId: place.chatId,
				}),
			);
			return { id: input.id };
		}),
	/** A one-off pin dropped into the conversation as a message. */
	send: protectedProcedure
		.input(sendLocationSchema)
		.mutation(async ({ input, ctx }) => {
			const participant = await requireChatCanSend(ctx, input.chatId);
			const existing = await ctx.repos.message.findByClientId(
				participant.id,
				input.clientMessageId,
			);
			if (existing) {
				if (existing.chatId !== input.chatId)
					throw new TRPCError({
						code: "CONFLICT",
						message: "Send identifier already used in another chat",
					});
				return existing;
			}
			if (
				input.replyToId &&
				!(await ctx.repos.message.validReply(
					input.replyToId,
					input.chatId,
					participant.id,
				))
			)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Reply target is unavailable",
				});
			const { message, created } = await ctx.repos.message.createIdempotent({
				chatId: input.chatId,
				senderId: participant.id,
				content: input.label || null,
				messageType: "LOCATION",
				clientMessageId: input.clientMessageId,
				replyToId: input.replyToId,
				attachmentUrl: locationUri({
					latitude: input.latitude,
					longitude: input.longitude,
					accuracy: input.accuracy ?? null,
				}),
			});
			if (created)
				after(() => announceMessage(ctx, message, ctx.session.user.id));
			return message;
		}),
});
