import { randomUUID } from "node:crypto";
import type { DirectVideoUpload, Prisma } from "@prisma/client";
import { mediaAttachmentMessageInclude, prisma } from "@wave/db";
import {
	DIRECT_VIDEO_PART_BYTES,
	type DirectVideoPlan,
	directVideoPart,
} from "@wave/db/schemas/direct-video";
import { MEDIA_TYPES, type MediaType } from "@wave/db/schemas/media.schemas";
import {
	completeB2Video,
	headB2Video,
	listB2Parts,
	removeB2Video,
	signB2Part,
	startB2Video,
} from "./b2-storage";
import {
	headCloudinaryVideo,
	removeDirectCloudinaryVideo,
	signCloudinaryVideo,
} from "./media-storage";

type UploadIdentity = Pick<DirectVideoUpload, "senderId" | "clientMessageId">;
type UploadInput = UploadIdentity &
	Pick<
		DirectVideoUpload,
		"chatId" | "fileSize" | "mimeType" | "content" | "replyToId"
	> & {
		storage: "b2" | "cloudinary";
	};

const cloudinaryGrantMs = 65 * 60_000;

export class DirectVideoError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}

function locked<T>(
	identity: UploadIdentity,
	run: (tx: Prisma.TransactionClient) => Promise<T>,
) {
	const key = `${identity.senderId}:${identity.clientMessageId}`;
	return prisma.$transaction(
		async (tx) => {
			await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text`;
			return run(tx);
		},
		{ timeout: 28_000 },
	);
}

export async function startDirectVideo(
	input: UploadInput,
): Promise<DirectVideoPlan> {
	const identity = {
		senderId: input.senderId,
		clientMessageId: input.clientMessageId,
	};
	const result = await locked(identity, async (tx) => {
		const where = { senderId_clientMessageId: identity };
		const message = await tx.message.findUnique({
			where,
			include: mediaAttachmentMessageInclude,
		});
		if (message) {
			if (message.chatId !== input.chatId)
				throw new DirectVideoError(
					409,
					"Send identifier already used in another chat",
				);
			return { message };
		}
		const previous = await tx.directVideoUpload.findUnique({ where });
		if (previous) {
			if (
				previous.chatId !== input.chatId ||
				previous.fileSize !== input.fileSize ||
				previous.mimeType !== input.mimeType ||
				previous.content !== input.content ||
				previous.replyToId !== input.replyToId
			)
				throw new DirectVideoError(
					409,
					"This send is already attached to another upload",
				);
			if (previous.cancelledAt)
				throw new DirectVideoError(409, "This upload was cancelled");
			if (previous.expiresAt && previous.expiresAt.getTime() > Date.now()) {
				const upload =
					previous.storage === "cloudinary"
						? await tx.directVideoUpload.update({
								where: { id: previous.id },
								data: { expiresAt: new Date(Date.now() + cloudinaryGrantMs) },
							})
						: previous;
				return { upload, fresh: false };
			}
			await removeUploadedVideo(previous);
			await tx.directVideoUpload.delete({ where: { id: previous.id } });
		}
		const ext = MEDIA_TYPES[input.mimeType as MediaType];
		const filename = `${randomUUID()}.${ext}`;
		const objectKey =
			input.storage === "b2" ? `wave/chat-media/b2-${filename}` : filename;
		const providerId =
			input.storage === "b2"
				? await startB2Video(objectKey, input.mimeType)
				: null;
		const expiresAt = new Date(
			Date.now() + (input.storage === "b2" ? 86_400_000 : cloudinaryGrantMs),
		);
		return {
			fresh: true,
			upload: await tx.directVideoUpload.create({
				data: { ...input, objectKey, providerId, expiresAt },
			}),
		};
	});
	if (result.message) return { status: "saved", message: result.message };
	const upload = result.upload;
	if (upload.storage === "cloudinary") {
		if (!result.fresh && (await headCloudinaryVideo(upload.objectKey)))
			return { status: "uploaded", uploadId: upload.id };
		const issuedAt =
			(upload.expiresAt?.getTime() ?? Date.now()) - cloudinaryGrantMs;
		return {
			status: "upload",
			storage: "cloudinary",
			uploadId: upload.id,
			...signCloudinaryVideo(upload.objectKey, Math.floor(issuedAt / 1000)),
		};
	}
	if (!result.fresh && (await headB2Video(upload.objectKey)))
		return { status: "uploaded", uploadId: upload.id };
	const providerId = b2UploadId(upload);
	const uploaded = new Map(
		(result.fresh ? [] : await listB2Parts(upload.objectKey, providerId)).map(
			(part) => [part.PartNumber, part],
		),
	);
	const needed: { number: number; size: number }[] = [];
	for (
		let number = 1;
		number <= Math.ceil(upload.fileSize / DIRECT_VIDEO_PART_BYTES);
		number++
	) {
		const size = directVideoPart(upload.fileSize, number)?.size;
		const part = uploaded.get(number);
		if (size && (part?.Size !== size || !part.ETag))
			needed.push({ number, size });
	}
	const parts = await Promise.all(
		needed.map(async ({ number, size }) => ({
			number,
			url: await signB2Part(upload.objectKey, providerId, number, size),
		})),
	);
	return { status: "upload", storage: "b2", uploadId: upload.id, parts };
}

function b2UploadId(upload: DirectVideoUpload) {
	if (!upload.providerId) throw new Error("Missing provider upload ID");
	return upload.providerId;
}

async function verifyVideo(
	upload: DirectVideoUpload,
	supplied: Record<string, string>,
) {
	if (upload.storage === "cloudinary") {
		const object = await headCloudinaryVideo(upload.objectKey);
		if (!object)
			throw new DirectVideoError(
				409,
				"Video upload is incomplete. Retry the send.",
			);
		if (
			object.bytes !== upload.fileSize ||
			object.format !== MEDIA_TYPES[upload.mimeType as MediaType]
		)
			throw new DirectVideoError(
				422,
				"Uploaded video does not match the selected file",
			);
		return;
	}
	let object = await headB2Video(upload.objectKey);
	if (!object) {
		const id = b2UploadId(upload);
		const parts = (await listB2Parts(upload.objectKey, id)).sort(
			(left, right) => (left.PartNumber ?? 0) - (right.PartNumber ?? 0),
		);
		if (parts.length !== Math.ceil(upload.fileSize / DIRECT_VIDEO_PART_BYTES))
			throw new DirectVideoError(
				409,
				"Video upload is incomplete. Retry the send.",
			);
		const complete = parts.map(({ PartNumber, Size, ETag }, i) => {
			if (
				PartNumber !== i + 1 ||
				Size !== directVideoPart(upload.fileSize, i + 1)?.size ||
				!ETag ||
				(supplied[i + 1] &&
					supplied[i + 1]?.replaceAll('"', "") !== ETag.replaceAll('"', ""))
			)
				throw new DirectVideoError(
					409,
					"Video parts could not be verified. Retry the send.",
				);
			return { PartNumber, ETag };
		});
		await completeB2Video(upload.objectKey, id, complete);
		object = await headB2Video(upload.objectKey);
	}
	if (
		object?.ContentLength !== upload.fileSize ||
		object.ContentType !== upload.mimeType
	)
		throw new DirectVideoError(
			422,
			"Uploaded video does not match the selected file",
		);
}

export async function completeDirectVideo(
	upload: DirectVideoUpload,
	supplied: Record<string, string>,
) {
	return locked(upload, async (tx) => {
		const where = {
			senderId_clientMessageId: {
				senderId: upload.senderId,
				clientMessageId: upload.clientMessageId,
			},
		};
		const already = await tx.message.findUnique({
			where,
			include: mediaAttachmentMessageInclude,
		});
		if (already) {
			if (already.chatId !== upload.chatId)
				throw new DirectVideoError(
					409,
					"Send identifier already used in another chat",
				);
			return { message: already, created: false };
		}
		const current = await tx.directVideoUpload.findUnique({
			where: { id: upload.id },
		});
		if (
			!current?.expiresAt ||
			current.expiresAt.getTime() < Date.now() ||
			current.cancelledAt
		)
			throw new DirectVideoError(
				409,
				"Upload expired or was cancelled. Retry the send.",
			);
		if (current.replyToId) {
			const reply = await tx.message.findFirst({
				where: {
					id: current.replyToId,
					chatId: current.chatId,
					deletedBy: {
						none: {
							OR: [
								{ deleteType: "EVERYONE" },
								{ deleteType: "SELF", chatParticipantId: current.senderId },
							],
						},
					},
				},
				select: { id: true },
			});
			if (!reply)
				throw new DirectVideoError(422, "Reply target is unavailable");
		}

		await verifyVideo(current, supplied);
		const filename = current.objectKey.split("/").at(-1);
		const message = await tx.message.create({
			data: {
				chatId: current.chatId,
				senderId: current.senderId,
				content: current.content,
				clientMessageId: current.clientMessageId,
				replyToId: current.replyToId,
				messageType: "VIDEO",
				messageStatus: "SENT",
				MessageAttachment: {
					create: {
						attachmentUrl: `/api/chat/media/${filename}`,
						storage: current.storage,
						objectKey: current.objectKey,
						sizeBytes: current.fileSize,
						mimeType: current.mimeType,
					},
				},
			},
			include: mediaAttachmentMessageInclude,
		});
		await tx.directVideoUpload.update({
			where: { id: current.id },
			data: { expiresAt: null, providerId: null },
		});
		return { message, created: true };
	});
}

function removeUploadedVideo(upload: DirectVideoUpload) {
	return upload.storage === "b2"
		? removeB2Video(upload.objectKey, upload.providerId)
		: removeDirectCloudinaryVideo(upload.objectKey);
}

export async function cancelDirectVideo(upload: DirectVideoUpload) {
	await locked(upload, async (tx) => {
		const current = await tx.directVideoUpload.findUnique({
			where: { id: upload.id },
		});
		if (!current?.expiresAt) return; // A completed send can only be removed with Unsend.
		const now = new Date();
		await tx.directVideoUpload.update({
			where: { id: current.id },
			data: {
				cancelledAt: now,
				expiresAt: current.storage === "b2" ? now : current.expiresAt,
			},
		});
	});
	await cleanupDirectVideo(upload);
}

export async function cleanupDirectVideo(upload: DirectVideoUpload) {
	await locked(upload, async (tx) => {
		const current = await tx.directVideoUpload.findUnique({
			where: { id: upload.id },
		});
		if (
			!current?.expiresAt ||
			(!current.cancelledAt && current.expiresAt.getTime() > Date.now())
		)
			return;
		if (
			await tx.messageAttachment.findUnique({
				where: { objectKey: current.objectKey },
			})
		)
			return;
		await removeUploadedVideo(current);
		// A Cloudinary signature can still be used until it expires. Keep the cleanup record until then.
		if (current.expiresAt.getTime() <= Date.now())
			await tx.directVideoUpload.delete({ where: { id: current.id } });
	});
}

let nextSweep = 0;
export async function sweepDirectVideos(keys?: string[]) {
	if (!keys) {
		if (nextSweep > Date.now()) return;
		nextSweep = Date.now() + 60_000;
	}
	const uploads = await prisma.directVideoUpload.findMany({
		where: keys
			? { objectKey: { in: keys } }
			: { expiresAt: { lte: new Date() } },
		orderBy: { expiresAt: "asc" },
		take: 8,
	});
	const results = await Promise.allSettled(uploads.map(cleanupDirectVideo));
	if (results.some((result) => result.status === "rejected"))
		console.warn("A direct video cleanup will be retried");
}
