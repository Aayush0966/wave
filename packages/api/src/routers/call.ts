import { TRPCError } from "@trpc/server";
import { type MessageFull, prisma } from "@wave/db";
import {
	type CallKey,
	type CallKind,
	type CallStatus,
	callKeySchema,
	callLeaseMs,
	callMessageLabel,
	callRingMs,
	callSignalSchema,
} from "@wave/db/schemas/call.schemas";
import {
	broadcast,
	chatChannel,
	notifyChatList,
	userChannel,
} from "../chat-events";
import type { Context } from "../context";
import { callIceServers } from "../ice-servers";
import { sendCallPush } from "../message-notifications";
import { protectedProcedure, router } from "../trpc";

type Call = NonNullable<
	Awaited<ReturnType<typeof prisma.voiceCall.findUnique>>
>;
type Transaction = Pick<typeof prisma, "message" | "voiceCall">;
type Member = {
	id: string;
	userId: string;
	user: { name: string; image: string | null };
};

async function withCall<T>(
	input: CallKey,
	userId: string,
	checkBlock: boolean,
	work: (
		tx: Transaction,
		current: Call | null,
		members: Member[],
		peer: Member,
	) => Promise<T>,
) {
	return prisma.$transaction(async (tx) => {
		// Serialize invites, answers, and terminal writes for this chat across API workers.
		await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${input.chatId}, 812))`;
		const members = await tx.chatParticipant.findMany({
			where: { chatId: input.chatId, chat: { deletedAt: null } },
			select: {
				id: true,
				userId: true,
				user: { select: { name: true, image: true } },
			},
		});
		const peer = members.find((member) => member.userId !== userId);
		if (
			members.length !== 2 ||
			!peer ||
			!members.some((member) => member.userId === userId)
		)
			throw new TRPCError({
				code: "NOT_FOUND",
				message: "One-to-one conversation not found.",
			});
		if (
			checkBlock &&
			(await tx.userBlock.findFirst({
				where: {
					OR: [
						{ blockerId: userId, blockedId: peer.userId },
						{ blockerId: peer.userId, blockedId: userId },
					],
				},
			}))
		)
			throw new TRPCError({
				code: "FORBIDDEN",
				message: "Calling is unavailable in this conversation.",
			});
		const current = await tx.voiceCall.findUnique({
			where: { chatId: input.chatId },
		});
		return work(tx, current, members, peer);
	});
}

function finish(
	tx: Transaction,
	call: Call,
	members: Member[],
	status: CallStatus,
	endedAt = Date.now(),
): Promise<MessageFull> {
	const caller = members.find((member) => member.userId === call.callerId);
	if (!caller) throw new TRPCError({ code: "NOT_FOUND" });
	const duration =
		status === "answered"
			? Math.max(
					0,
					Math.floor(
						(endedAt - (call.startedAt ?? new Date(endedAt)).getTime()) / 1000,
					),
				)
			: null;
	// The call UUID is the message UUID. Both participants can safely retry a terminal request.
	return tx.voiceCall.delete({ where: { id: call.id } }).then(() =>
		tx.message
			.create({
				data: {
					id: call.id,
					chatId: call.chatId,
					senderId: caller.id,
					messageType: "CALL",
					messageStatus: "SENT",
					callStatus: status,
					callDurationSeconds: duration,
					callKind: call.kind,
					content: callMessageLabel(status, duration ?? 0, call.kind),
				},
				include: {
					seenBy: true,
					reacts: true,
					deletedBy: true,
					MessageAttachment: true,
				},
			})
			.then((message) => ({ ...message, replyTo: null })),
	);
}

async function publishFinished(
	ctx: Context,
	message: MessageFull,
	fromUserId: string,
) {
	const status = message.callStatus;
	const channel = chatChannel(message.chatId);
	await Promise.all([
		broadcast(channel, status === "declined" ? "call-declined" : "call-ended", {
			callId: message.id,
			chatId: message.chatId,
			fromUserId,
			payload: { status },
		}),
		broadcast(channel, "new-message", message).then(() =>
			notifyChatList(ctx, message.chatId),
		),
	]);
}

function endProcedure(decline: boolean) {
	return protectedProcedure
		.input(callKeySchema)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			const saved = await withCall(
				input,
				userId,
				false,
				async (tx, call, members) => {
					if (call?.id !== input.callId) return null;
					if (decline && (call.callerId === userId || call.acceptedAt))
						throw new TRPCError({
							code: "PRECONDITION_FAILED",
							message: "This call can no longer be declined.",
						});
					const status = call.acceptedAt
						? "answered"
						: decline && call.createdAt.getTime() + callRingMs > Date.now()
							? "declined"
							: "missed";
					return finish(tx, call, members, status);
				},
			);
			if (saved) await publishFinished(ctx, saved, userId);
		});
}

function inviteProcedure(kind: CallKind) {
	return protectedProcedure
		.input(callKeySchema)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			const { expiresAt, peerId, stale, caller } = await withCall(
				input,
				userId,
				true,
				async (tx, current, members, peer) => {
					const now = Date.now();
					let stale: MessageFull | null = null;
					if (current) {
						const ringingUntil = current.createdAt.getTime() + callRingMs;
						const expiresAt = current.acceptedAt
							? current.updatedAt.getTime() + callLeaseMs
							: ringingUntil;
						if (expiresAt > now)
							throw new TRPCError({
								code: "CONFLICT",
								message: "A call is already in progress in this conversation.",
							});
						stale = await finish(
							tx,
							current,
							members,
							current.acceptedAt ? "answered" : "missed",
							current.updatedAt.getTime(),
						);
					}
					if (
						await tx.message.findUnique({
							where: { id: input.callId },
							select: { id: true },
						})
					)
						throw new TRPCError({
							code: "CONFLICT",
							message: "This call has already ended.",
						});
					const created = await tx.voiceCall.create({
						data: {
							id: input.callId,
							chatId: input.chatId,
							callerId: userId,
							kind,
						},
					});
					return {
						expiresAt: created.createdAt.getTime() + callRingMs,
						peerId: peer.userId,
						stale,
						caller:
							members.find((member) => member.userId === userId)?.user ??
							ctx.session.user,
					};
				},
			);
			await Promise.all([
				broadcast(
					userChannel(peerId),
					// Older native clients only listen for voice invites.
					kind === "video" ? "video-call-invite" : "call-invite",
					{
						...input,
						fromUserId: userId,
						payload: {
							name: caller.name,
							image: caller.image ?? null,
							expiresAt,
							kind,
						},
					},
				),
				sendCallPush(peerId, input.chatId, caller.name, kind).catch(() => {}),
				stale && publishFinished(ctx, stale, userId),
			]);
			return { expiresAt };
		});
}

export const call = router({
	/** STUN plus TURN relay credentials, fetched fresh for each call. */
	iceServers: protectedProcedure.query(() => callIceServers()),
	invite: inviteProcedure("voice"),
	inviteVideo: inviteProcedure("video"),
	accept: protectedProcedure
		.input(callKeySchema)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			await withCall(input, userId, true, async (tx, call) => {
				if (
					call?.id !== input.callId ||
					call.callerId === userId ||
					(!call.acceptedAt &&
						call.createdAt.getTime() + callRingMs <= Date.now())
				)
					throw new TRPCError({
						code: "PRECONDITION_FAILED",
						message: "This call has already ended.",
					});
				if (!call.acceptedAt)
					await tx.voiceCall.update({
						where: { id: call.id },
						data: { acceptedAt: new Date() },
					});
			});
			await broadcast(chatChannel(input.chatId), "call-accepted", {
				...input,
				fromUserId: userId,
			});
		}),
	decline: endProcedure(true),
	end: endProcedure(false),
	signal: protectedProcedure
		.input(callKeySchema.extend({ payload: callSignalSchema }))
		.mutation(async ({ ctx, input: { payload, ...input } }) => {
			const userId = ctx.session.user.id;
			await withCall(input, userId, true, async (tx, call) => {
				if (call?.id !== input.callId || !call.acceptedAt)
					throw new TRPCError({
						code: "PRECONDITION_FAILED",
						message: "This call is no longer active.",
					});
				const caller = call.callerId === userId;
				if (
					(payload.type === "offer" && !caller) ||
					(payload.type === "answer" && caller)
				)
					throw new TRPCError({ code: "FORBIDDEN" });
				if (payload.type === "connected" || payload.type === "heartbeat") {
					const now = new Date();
					await tx.voiceCall.update({
						where: { id: call.id },
						data: {
							updatedAt: now,
							...(payload.type === "connected" &&
								!call.startedAt && { startedAt: now }),
						},
					});
				}
			});
			if (payload.type !== "connected" && payload.type !== "heartbeat")
				await broadcast(chatChannel(input.chatId), "call-signal", {
					...input,
					fromUserId: userId,
					payload,
				});
		}),
});
