import { commonsFile } from "@/lib/commons-gifs";
export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ id: string }> },
) {
	const { id } = await params;
	if (!/^[1-9]\d{0,10}$/.test(id)) return new Response(null, { status: 404 });
	try {
		const url = await commonsFile(id);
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
				Link: `<https://commons.wikimedia.org/?curid=${id}>; rel="describedby"`,
			},
		});
	} catch {
		return new Response(null, { status: 503 });
	}
}
