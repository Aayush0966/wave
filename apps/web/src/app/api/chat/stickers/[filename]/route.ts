import { createContext } from "@wave/api";
import {
	readSticker,
	STICKER_URL_PREFIX,
	validStickerFilename,
} from "@wave/api/sticker-storage";

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ filename: string }> },
) {
	const ctx = await createContext(request);
	if (!ctx.session) return new Response(null, { status: 401 });
	const { filename } = await params;
	if (!validStickerFilename(filename))
		return new Response(null, { status: 404 });
	if (
		!(await ctx.repos.sticker.canView(
			`${STICKER_URL_PREFIX}${filename}`,
			ctx.session.user.id,
		))
	)
		return new Response(null, { status: 404 });
	try {
		const image = await readSticker(filename);
		if (!image) return new Response(null, { status: 404 });
		return new Response(image as BodyInit, {
			headers: {
				"Content-Type": "image/webp",
				// Sticker files never change once written.
				"Cache-Control": "private, max-age=604800, immutable",
				"X-Content-Type-Options": "nosniff",
			},
		});
	} catch {
		return new Response(null, { status: 502 });
	}
}
