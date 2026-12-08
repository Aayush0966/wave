import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createContext } from "@wave/api";
import { sweepDirectVideos } from "@wave/api/direct-video";
import { sweepMediaIfDue } from "@wave/api/media-cleanup";
import { announceMessage } from "@wave/api/message-notifications";
import { type MessageFull, prisma } from "@wave/db";
import { commonsId, gifPath, giphyId } from "@wave/db/schemas/catalog-gif";
import { MAX_MESSAGE_LENGTH } from "@wave/db/schemas/message.schemas";
import { VOICE_BARS, type VoiceShape } from "@wave/db/schemas/voice";
import { knownNotoGif } from "@wave/state/emoji/picker";
import { after } from "next/server";
import { z } from "zod";
import {
	MAX_MEDIA_BYTES,
	MEDIA_TYPES,
	matchesMediaSignature,
	validateMedia,
} from "@/lib/chat-media";
import {
	deleteMediaFromCloudinary,
	isCloudinaryConfigured,
	mediaDirectory,
	requireMediaBackendInProduction,
	uploadMediaToCloudinary,
} from "@/lib/chat-media-storage";
import { commonsFile } from "@/lib/commons-gifs";
import { giphyFile } from "@/lib/giphy-gifs";
import { clearUploadParts, saveUploadPart } from "@/lib/video-upload-parts";

export function POST(request: Request) {
	return sendMedia(request, false);
}

export function PUT(request: Request) {
	return sendMedia(request, true);
}

async function sendMedia(request: Request, transferringVideo: boolean) {
	const ctx = await createContext(request);
	if (!ctx.session)
		return Response.json({ error: "Authentication required" }, { status: 401 });
	const origin = request.headers.get("origin");
	// Native apps send no Origin. Browsers always send one on POST, and the custom header forces a CORS preflight, so cross-site pages cannot forge it.
	const nativeClient =
		!origin && request.headers.get("x-wave-client") === "native";
	if (!nativeClient && origin !== new URL(request.url).origin) {
		return Response.json({ error: "Invalid origin" }, { status: 403 });
	}
	// Bound the request before parsing multipart data, including clients without Content-Length.
	const reader = request.body?.getReader();
	if (!reader)
		return Response.json({ error: "Choose a file" }, { status: 400 });
	const chunks: Uint8Array[] = [];
	let size = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > MAX_MEDIA_BYTES + 64 * 1024) {
			await reader.cancel();
			return Response.json(
				{ error: "Files must be 25 MB or smaller" },
				{ status: 413 },
			);
		}
		chunks.push(value);
	}
	let form: FormData;
	try {
		form = await new Response(Buffer.concat(chunks), {
			headers: { "Content-Type": request.headers.get("content-type") || "" },
		}).formData();
	} catch {
		return Response.json({ error: "Invalid upload" }, { status: 400 });
	}
	const file = form.get("file");
	const chatId = String(form.get("chatId") || "");
	const content = String(form.get("content") || "").trim();
	const key = z.string().uuid().safeParse(form.get("clientMessageId"));
	const replyToId = String(form.get("replyToId") || "") || undefined;
	if (!key.success)
		return Response.json(
			{ error: "A valid send identifier is required" },
			{ status: 400 },
		);
	const gifId = form.get("gifId");
	const giphyEntry = typeof gifId === "string" && giphyId(gifId);
	const commonsPage = typeof gifId === "string" && commonsId(gifId);
	const gif =
		typeof gifId === "string" &&
		(giphyEntry || commonsPage || knownNotoGif.has(gifId))
			? gifPath(gifId)
			: null;
	if ((!gif && !(file instanceof File)) || (gif && file))
		return Response.json({ error: "Choose one file or GIF" }, { status: 400 });
	const validation = file instanceof File ? validateMedia(file) : null;
	const totalBytes = form.get("totalBytes");
	const partIndex = form.get("partIndex");
	if (
		transferringVideo &&
		(!(file instanceof File) ||
			!file.type.startsWith("video/") ||
			typeof totalBytes !== "string" ||
			typeof partIndex !== "string" ||
			!/^\d+$/.test(totalBytes) ||
			!/^\d+$/.test(partIndex))
	) {
		return Response.json(
			{ error: "Invalid video upload part" },
			{ status: 400 },
		);
	}
	if (validation || content.length > MAX_MESSAGE_LENGTH)
		return Response.json(
			{ error: validation || "Caption is too long" },
			{ status: 400 },
		);
	let voice: VoiceShape | undefined;
	if (
		file instanceof File &&
		file.type.startsWith("audio/") &&
		form.has("voice")
	) {
		try {
			voice = z
				.object({
					durationMs: z
						.number()
						.int()
						.positive()
						.max(24 * 60 * 60 * 1000),
					waveform: z
						.array(z.number().int().min(0).max(100))
						.length(VOICE_BARS),
				})
				.parse(JSON.parse(String(form.get("voice"))));
		} catch {
			return Response.json(
				{ error: "Invalid voice waveform" },
				{ status: 400 },
			);
		}
	}
	const [participant, blockStatus] = await Promise.all([
		ctx.repos.message.getParticipant(chatId, ctx.session.user.id),
		ctx.repos.chat.getBlockStatus(chatId, ctx.session.user.id),
	]);
	if (!participant)
		return Response.json({ error: "Chat not found" }, { status: 404 });
	if (blockStatus.isBlocked)
		return Response.json(
			{ error: "Messaging is blocked for this conversation" },
			{ status: 403 },
		);
	const existing = await ctx.repos.message.findByClientId(
		participant.id,
		key.data,
	);
	if (existing) {
		if (existing.chatId !== chatId)
			return Response.json(
				{ error: "Send identifier already used in another chat" },
				{ status: 409 },
			);
		return Response.json(existing);
	}
	if (
		replyToId &&
		!(await ctx.repos.message.validReply(replyToId, chatId, participant.id))
	)
		return Response.json(
			{ error: "Reply target is unavailable" },
			{ status: 400 },
		);
	if (giphyEntry || commonsPage) {
		try {
			const url = giphyEntry
				? await giphyFile(giphyEntry)
				: await commonsFile(commonsPage as string);
			if (!url)
				return Response.json(
					{ error: "This GIF is unavailable." },
					{ status: 404 },
				);
		} catch {
			return Response.json(
				{ error: "Could not load this GIF. Please retry." },
				{ status: 503 },
			);
		}
	}
	const upload = { senderId: participant.id, clientMessageId: key.data };
	let assembledVideo: Buffer | undefined;
	if (transferringVideo && file instanceof File) {
		const result = await saveUploadPart(
			upload,
			file,
			Number(totalBytes),
			Number(partIndex),
		);
		if (result instanceof Response) return result;
		assembledVideo = result;
	}
	let attachmentUrl = gif ?? "";
	let localPath: string | undefined;
	let storedOnCloudinary = false;
	let storedFilename: string | undefined;
	let messageType: "IMAGE" | "VIDEO" | "AUDIO" = "IMAGE";
	if (file instanceof File) {
		const bytes = assembledVideo ?? Buffer.from(await file.arrayBuffer());
		if (!matchesMediaSignature(bytes, file.type))
			return Response.json(
				{ error: "File contents do not match its media type" },
				{ status: 400 },
			);
		const filename = `${randomUUID()}.${MEDIA_TYPES[file.type as keyof typeof MEDIA_TYPES]}`;
		requireMediaBackendInProduction();
		if (isCloudinaryConfigured()) {
			await uploadMediaToCloudinary(bytes, filename);
			storedOnCloudinary = true;
			storedFilename = filename;
		} else {
			const directory = mediaDirectory();
			await mkdir(directory, { recursive: true });
			localPath = path.join(/* turbopackIgnore: true */ directory, filename);
			await writeFile(localPath, bytes, { flag: "wx", mode: 0o600 });
		}
		attachmentUrl = `/api/chat/media/${filename}`;
		messageType = file.type.startsWith("audio/")
			? "AUDIO"
			: file.type.startsWith("video/")
				? "VIDEO"
				: "IMAGE";
	}
	const discardStoredMedia = async () => {
		if (localPath) await unlink(localPath).catch(() => {});
		else if (storedOnCloudinary && storedFilename)
			await deleteMediaFromCloudinary(storedFilename);
	};
	let message: MessageFull;
	let created: boolean;
	try {
		({ message, created } = await ctx.repos.message.createIdempotent({
			chatId,
			senderId: participant.id,
			content: content || null,
			messageType,
			attachmentUrl,
			voice,
			clientMessageId: key.data,
			replyToId,
		}));
		if (
			(localPath || storedOnCloudinary) &&
			!message.MessageAttachment.some((a) => a.attachmentUrl === attachmentUrl)
		) {
			await discardStoredMedia();
		}
	} catch (error) {
		await discardStoredMedia();
		throw error;
	}
	if (message.chatId !== chatId)
		return Response.json(
			{ error: "Send identifier already used in another chat" },
			{ status: 409 },
		);
	const saved = message;
	const senderUserId = ctx.session.user.id;

	after(async () => {
		await Promise.all([
			sweepMediaIfDue(prisma),
			sweepDirectVideos().catch(() => {}),
			assembledVideo &&
				clearUploadParts(upload).catch(() => {
					console.warn("Couldn’t clear video upload parts");
				}),
			created && announceMessage(ctx, saved, senderUserId),
		]);
	});
	return Response.json(message, { status: 201 });
}
