import { fetchGiphyFile } from "@/lib/giphy-gifs";

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ id: string }> },
) {
	const { id } = await params;
	if (!/^[A-Za-z0-9]{1,64}$/.test(id))
		return new Response(null, { status: 404 });
	try {
		const response = await fetchGiphyFile(id);
		if (!response) return new Response(null, { status: 404 });
		return new Response(response.body, {
			headers: {
				"Content-Type": "image/gif",
				"Cache-Control":
					"public, max-age=86400, stale-while-revalidate=604800, immutable",
				"X-Content-Type-Options": "nosniff",
				Link: `<https://giphy.com/gifs/${id}>; rel="describedby"`,
			},
		});
	} catch {
		return new Response(null, { status: 503 });
	}
}
