import { createContext } from "@wave/api";
import {
	cancelDirectVideo,
	completeDirectVideo,
	DirectVideoError,
	startDirectVideo,
	sweepDirectVideos,
} from "@wave/api/direct-video";
import { announceMessage } from "@wave/api/message-notifications";
import { prisma } from "@wave/db";
import { VIDEO_TYPES, videoUploadStorage } from "@wave/db/schemas/direct-video";
import { MAX_MESSAGE_LENGTH } from "@wave/db/schemas/message.schemas";
import { after } from "next/server";
import { z } from "zod";

export const maxDuration = 60;

const start = z.object({
	chatId: z.uuid(),
	clientMessageId: z.uuid(),
	fileName: z.string().min(1).max(255),
	fileSize: z.number().int(),
	mimeType: z.enum(VIDEO_TYPES),
	content: z.string().trim().max(MAX_MESSAGE_LENGTH),
	replyToId: z.uuid().optional(),
});
const finish = z.object({
	uploadId: z.uuid(),
	parts: z
		.record(z.string().regex(/^[1-9][0-9]?$/), z.string().max(128))
		.optional(),
});
const cancel = z.object({ chatId: z.uuid(), clientMessageId: z.uuid() });

const reply = (data: unknown, status = 200) =>
	Response.json(data, {
		status,
		headers: { "Cache-Control": "private, no-store" },
	});

async function control(
	request: Request,
	operation: "start" | "complete" | "cancel",
) {
	const ctx = await createContext(request);
	if (!ctx.session) return reply({ error: "Authentication required" }, 401);
	const userId = ctx.session.user.id;
	const origin = request.headers.get("origin");
	const native = !origin && request.headers.get("x-wave-client") === "native";
	if (!native && origin !== new URL(request.url).origin)
		return reply({ error: "Invalid origin" }, 403);

	const readParticipant = async (chatId: string) => {
		const [participant, block] = await Promise.all([
			prisma.chatParticipant.findFirst({
				where: { chatId, userId, removedAt: null, chat: { deletedAt: null } },
			}),
			ctx.repos.chat.getBlockStatus(chatId, userId),
		]);
		if (!participant) throw new DirectVideoError(404, "Chat not found");
		if (block.isBlocked)
			throw new DirectVideoError(403, "Messaging is blocked");
		return participant;
	};
	try {
		const reader = request.body?.getReader();
		const bytes: Uint8Array[] = [];
		let size = 0;
		while (reader) {
			const { value, done } = await reader.read();
			if (done) break;
			size += value.length;
			if (size > 32_768) {
				await reader.cancel();
				return reply({ error: "Invalid upload request" }, 400);
			}
			bytes.push(value);
		}
		const body: unknown = JSON.parse(Buffer.concat(bytes).toString("utf8"));
		if (operation === "cancel") {
			const input = cancel.parse(body);
			const participant = await ctx.repos.message.getParticipant(
				input.chatId,
				userId,
			);
			const upload =
				participant &&
				(await prisma.directVideoUpload.findFirst({
					where: {
						chatId: input.chatId,
						senderId: participant.id,
						clientMessageId: input.clientMessageId,
					},
				}));
			if (upload) await cancelDirectVideo(upload);
			return new Response(null, { status: 204 });
		}
		after(() => sweepDirectVideos().catch(() => {}));
		if (operation === "start") {
			const { fileName: _fileName, ...input } = start.parse(body);
			const storage = videoUploadStorage(input.fileSize);
			if (storage !== "b2" && storage !== "cloudinary")
				return reply(
					{ error: "File size is outside the direct video upload limit" },
					413,
				);
			const participant = await readParticipant(input.chatId);
			const plan = await startDirectVideo({
				...input,
				storage,
				senderId: participant.id,
				content: input.content || null,
				replyToId: input.replyToId ?? null,
			});
			return reply(plan);
		}
		const { uploadId, parts } = finish.parse(body);
		const upload = await prisma.directVideoUpload.findUnique({
			where: { id: uploadId },
		});
		if (!upload) return reply({ error: "Upload not found" }, 404);
		const participant = await readParticipant(upload.chatId);
		if (participant.id !== upload.senderId)
			return reply({ error: "Upload not found" }, 404);
		try {
			const { message, created } = await completeDirectVideo(
				upload,
				parts ?? {},
			);
			if (created) after(() => announceMessage(ctx, message, userId));
			return reply(message, created ? 201 : 200);
		} catch (error) {
			if (error instanceof DirectVideoError && error.status === 422)
				await cancelDirectVideo(upload).catch(() => {});
			throw error;
		}
	} catch (error) {
		if (error instanceof z.ZodError || error instanceof SyntaxError)
			return reply({ error: "Invalid upload request" }, 400);
		if (error instanceof DirectVideoError)
			return reply({ error: error.message }, error.status);
		console.warn("Direct video storage request failed");
		return reply(
			{ error: "Video storage is temporarily unavailable. Retry the send." },
			503,
		);
	}
}

export function POST(request: Request) {
	return control(request, "start");
}
export function PATCH(request: Request) {
	return control(request, "complete");
}
export function DELETE(request: Request) {
	return control(request, "cancel");
}
