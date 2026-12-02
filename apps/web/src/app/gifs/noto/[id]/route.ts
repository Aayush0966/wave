import { gifOriginUrl, validGifId } from "@wave/db/schemas/catalog-gif";
import { knownNotoGif } from "@wave/state/emoji/picker";

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ id: string }> },
) {
	const { id } = await params;
	if (!validGifId(id) || !knownNotoGif.has(id))
		return new Response(null, { status: 404 });
	const response = await fetch(gifOriginUrl(id), {
		next: { revalidate: 86400 },
	});
	if (!response.ok)
		return new Response(null, { status: response.status === 404 ? 404 : 502 });
	return new Response(response.body, {
		headers: {
			"Content-Type": "image/gif",
			"Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
			Link: '<https://creativecommons.org/licenses/by/4.0/>; rel="license", <https://googlefonts.github.io/noto-emoji-animation/>; rel="author"',
		},
	});
}
