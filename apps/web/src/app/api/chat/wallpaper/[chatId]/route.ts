import { randomUUID } from "node:crypto";
import { createContext } from "@wave/api";
import { requireChatCanSend } from "@wave/api/chat-access";
import { broadcast, chatChannel } from "@wave/api/chat-events";
import { prisma } from "@wave/db";
import {
	chatBackgroundMetadata,
	WALLPAPER_DIM_MAX,
	wallpaperPhotoMaxBytes,
} from "@wave/db/schemas/chat-background";
import { after } from "next/server";
import sharp from "sharp";

type RouteParams = { params: Promise<{ chatId: string }> };

export async function GET(request: Request, { params }: RouteParams) {
	const ctx = await createContext(request);
	if (!ctx.session) return new Response(null, { status: 401 });
	const { chatId } = await params;
	const photoId = new URL(request.url).searchParams.get("v");
	if (!photoId) return new Response(null, { status: 404 });
	const background = await prisma.chatBackground.findFirst({
		where: {
			chatId,
			style: "photo",
			photoId,
			chat: {
				deletedAt: null,
				chatParticipants: {
					some: { userId: ctx.session.user.id, removedAt: null },
				},
			},
		},
		select: { photo: true },
	});
	if (!background?.photo) return new Response(null, { status: 404 });
	return new Response(new Uint8Array(background.photo), {
		headers: {
			"Content-Type": "image/jpeg",
			"Cache-Control": "private, no-store",
			"X-Content-Type-Options": "nosniff",
		},
	});
}

export async function POST(request: Request, { params }: RouteParams) {
	const ctx = await createContext(request);
	if (!ctx.session)
		return Response.json(
			{ error: "Sign in to change the background." },
			{ status: 401 },
		);
	const origin = request.headers.get("origin");
	const native = !origin && request.headers.get("x-wave-client") === "native";
	if (!native && origin !== new URL(request.url).origin)
		return Response.json({ error: "Invalid origin" }, { status: 403 });
	const { chatId } = await params;
	const participant = await requireChatCanSend(ctx, chatId).catch(() => null);
	if (!participant || participant.removedAt)
		return Response.json(
			{ error: "This conversation is unavailable." },
			{ status: 403 },
		);
	const reader = request.body?.getReader();
	if (!reader)
		return Response.json({ error: "Choose a photo." }, { status: 400 });

	const chunks: Uint8Array[] = [];
	let size = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > wallpaperPhotoMaxBytes) {
			await reader.cancel();
			return Response.json(
				{ error: "Choose a photo under 3 MB." },
				{ status: 413 },
			);
		}
		chunks.push(value);
	}
	let photo: Buffer;
	try {
		photo = await sharp(Buffer.concat(chunks), { limitInputPixels: 16_000_000 })
			.rotate()
			.resize({
				width: 1080,
				height: 1920,
				fit: "inside",
				withoutEnlargement: true,
			})
			.jpeg({ quality: 83 })
			.toBuffer();
	} catch {
		return Response.json(
			{ error: "Couldn’t open this photo." },
			{ status: 400 },
		);
	}
	const dimParam = new URL(request.url).searchParams.get("dim");
	const dim = dimParam === null ? null : Number(dimParam);
	if (
		dim !== null &&
		(!Number.isFinite(dim) || dim < 0 || dim > WALLPAPER_DIM_MAX)
	)
		return Response.json({ error: "Invalid photo dimming." }, { status: 400 });
	const data = {
		style: "photo",
		photoId: randomUUID(),
		photo: new Uint8Array(photo),
		dim,
	};
	const background = await prisma.chatBackground.upsert({
		where: { chatId },
		create: { chatId, ...data },
		update: data,
		select: chatBackgroundMetadata,
	});
	after(() => broadcast(chatChannel(chatId), "appearance-updated", {}));
	return Response.json(background);
}
