import { createContext } from "@wave/api";
import {
	deleteSticker,
	MAX_STICKER_SOURCE_BYTES,
	renderSticker,
	writeSticker,
} from "@wave/api/sticker-storage";
import { MAX_STICKERS, STICKER_SHAPES } from "@wave/db";
import { z } from "zod";

const STICKER_SOURCES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Turns an uploaded photo into a die-cut sticker and adds it to the sender's library. */
export async function POST(request: Request) {
	const ctx = await createContext(request);
	if (!ctx.session)
		return Response.json({ error: "Authentication required" }, { status: 401 });
	const origin = request.headers.get("origin");
	// Native apps send no Origin. Browsers always send one on POST, and the custom header forces a CORS preflight, so cross-site pages cannot forge it.
	const nativeClient =
		!origin && request.headers.get("x-wave-client") === "native";
	if (!nativeClient && origin !== new URL(request.url).origin)
		return Response.json({ error: "Invalid origin" }, { status: 403 });
	// Bound the request before parsing multipart data, including clients without Content-Length.
	const reader = request.body?.getReader();
	if (!reader)
		return Response.json({ error: "Choose a photo" }, { status: 400 });
	const chunks: Uint8Array[] = [];
	let size = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > MAX_STICKER_SOURCE_BYTES + 64 * 1024) {
			await reader.cancel();
			return Response.json(
				{ error: "Choose a photo under 12 MB." },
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
	const shape = z
		.enum([...STICKER_SHAPES, "cutout"] as const)
		.safeParse(form.get("shape"));
	if (!shape.success)
		return Response.json({ error: "Choose a sticker shape" }, { status: 400 });
	if (
		!(file instanceof File) ||
		!STICKER_SOURCES.has(file.type) ||
		file.size === 0 ||
		file.size > MAX_STICKER_SOURCE_BYTES
	)
		return Response.json(
			{ error: "Choose a JPEG, PNG or WebP photo under 12 MB." },
			{ status: 400 },
		);
	if ((await ctx.repos.sticker.count(ctx.session.user.id)) >= MAX_STICKERS)
		return Response.json(
			{
				error: `Your library holds up to ${MAX_STICKERS} stickers. Remove one to add more.`,
			},
			{ status: 400 },
		);
	let rendered: Buffer;
	try {
		rendered = await renderSticker(
			Buffer.from(await file.arrayBuffer()),
			shape.data,
		);
	} catch {
		return Response.json(
			{ error: "This photo could not be turned into a sticker." },
			{ status: 400 },
		);
	}
	const url = await writeSticker(rendered);
	try {
		const sticker = await ctx.repos.sticker.save(ctx.session.user.id, url);
		return Response.json(sticker, { status: 201 });
	} catch (error) {
		await deleteSticker(url);
		throw error;
	}
}
