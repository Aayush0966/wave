import { GiphyConfigError, searchGiphy } from "@/lib/giphy-gifs";

export async function GET(request: Request) {
	const params = new URL(request.url).searchParams;
	const term = params.get("q")?.trim() ?? "";
	const offset = Number(params.get("offset") || 0);
	if (
		term.length > 100 ||
		!Number.isInteger(offset) ||
		offset < 0 ||
		offset > 4999
	)
		return Response.json({ error: "Invalid search" }, { status: 400 });
	try {
		return Response.json(await searchGiphy(term, offset), {
			headers: {
				"Cache-Control": "public, max-age=300",
				"X-Content-Type-Options": "nosniff",
			},
		});
	} catch (error) {
		return Response.json(
			{
				error:
					error instanceof GiphyConfigError ||
					(error instanceof Error && error.message.startsWith("GIPHY is busy"))
						? error.message
						: "GIF search is unavailable. Try again.",
			},
			{ status: 503 },
		);
	}
}
