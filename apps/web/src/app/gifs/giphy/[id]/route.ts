import { giphyFile } from "@/lib/giphy-gifs";

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ id: string }> },
) {
	const { id } = await params;
	if (!/^[A-Za-z0-9]{1,64}$/.test(id))
		return new Response(null, { status: 404 });
	try {
		const url = await giphyFile(id);
		if (!url) return new Response(null, { status: 404 });
		const response = await fetch(url, {
			cache: "no-store",
			signal: AbortSignal.timeout(15000),
		});
		if (
			!response.ok ||
			!response.headers.get("content-type")?.startsWith("image/gif")
		)
			return new Response(null, { status: 502 });
		return new Response(response.body, {
			headers: {
				"Content-Type": "image/gif",
				"Cache-Control": "public, max-age=86400",
				"X-Content-Type-Options": "nosniff",
				Link: `<https://giphy.com/gifs/${id}>; rel="describedby"`,
			},
		});
	} catch {
		return new Response(null, { status: 503 });
	}
}
