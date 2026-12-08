import { prisma } from "@wave/db";
import { matchesMediaSignature, videoUploadPart } from "./chat-media";

type Upload = { senderId: string; clientMessageId: string };

export function clearUploadParts({ senderId, clientMessageId }: Upload) {
	return prisma.$executeRaw`
		DELETE FROM "VideoUploadPart"
		WHERE "senderId" = ${senderId} AND "clientMessageId" = ${clientMessageId}
	`;
}

export async function saveUploadPart(
	{ senderId, clientMessageId }: Upload,
	file: File,
	total: number,
	index: number,
): Promise<Buffer | Response> {
	const part = videoUploadPart(total, index);
	if (!file.type.startsWith("video/") || !part || part.size !== file.size)
		return Response.json(
			{ error: "Invalid video upload part" },
			{ status: 400 },
		);

	const bytes = Buffer.from(await file.arrayBuffer());
	if (index === 0 && !matchesMediaSignature(bytes, file.type))
		return Response.json(
			{ error: "File contents do not match its media type" },
			{ status: 400 },
		);

	if (index === 0) {
		await prisma.$executeRaw`DELETE FROM "VideoUploadPart" WHERE "expiresAt" <= NOW()`;
	}
	await prisma.$executeRaw`
		INSERT INTO "VideoUploadPart" ("senderId", "clientMessageId", "partIndex", "totalBytes", "mediaType", "data", "expiresAt")
		VALUES (${senderId}, ${clientMessageId}, ${index}, ${total}, ${file.type}, ${bytes}, NOW() + INTERVAL '1 hour')
		ON CONFLICT ("senderId", "clientMessageId", "partIndex") DO UPDATE
		SET "totalBytes" = EXCLUDED."totalBytes", "mediaType" = EXCLUDED."mediaType",
			"data" = EXCLUDED."data", "expiresAt" = EXCLUDED."expiresAt"
	`;
	if (!part.last) return new Response(null, { status: 204 });

	const rows = await prisma.$queryRaw<
		{ partIndex: number; data: Uint8Array }[]
	>`
		SELECT "partIndex", "data" FROM "VideoUploadPart"
		WHERE "senderId" = ${senderId} AND "clientMessageId" = ${clientMessageId}
		  AND "totalBytes" = ${total} AND "mediaType" = ${file.type} AND "expiresAt" > NOW()
		ORDER BY "partIndex" ASC
	`;
	if (
		rows.length !== index + 1 ||
		rows.some(
			(row, i) =>
				row.partIndex !== i ||
				row.data.length !== videoUploadPart(total, i)?.size,
		)
	) {
		return Response.json(
			{ error: "The video upload is incomplete. Please retry." },
			{ status: 409 },
		);
	}
	return Buffer.concat(
		rows.map((row) => row.data),
		total,
	);
}
