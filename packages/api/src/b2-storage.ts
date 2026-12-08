import {
	AbortMultipartUploadCommand,
	CompleteMultipartUploadCommand,
	CreateMultipartUploadCommand,
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	ListPartsCommand,
	S3Client,
	UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

let client: S3Client | undefined;

function b2() {
	const { B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET, B2_ENDPOINT, B2_REGION } =
		process.env;
	if (
		!B2_KEY_ID ||
		!B2_APPLICATION_KEY ||
		!B2_BUCKET ||
		!B2_ENDPOINT ||
		!B2_REGION
	)
		throw new Error("Private B2 video storage is unavailable");
	const endpoint = new URL(B2_ENDPOINT);
	if (
		endpoint.protocol !== "https:" ||
		endpoint.hostname !== `s3.${B2_REGION}.backblazeb2.com`
	)
		throw new Error("Invalid B2 S3 endpoint");
	client ??= new S3Client({
		endpoint: endpoint.origin,
		region: B2_REGION,
		credentials: {
			accessKeyId: B2_KEY_ID,
			secretAccessKey: B2_APPLICATION_KEY,
		},
		forcePathStyle: true,
		requestChecksumCalculation: "WHEN_REQUIRED",
		responseChecksumValidation: "WHEN_REQUIRED",
		maxAttempts: 2,
		requestHandler: { requestTimeout: 8_000, throwOnRequestTimeout: true },
	});
	return { client, bucket: B2_BUCKET };
}

const status = (error: unknown) =>
	(error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata
		?.httpStatusCode;

export async function startB2Video(key: string, type: string) {
	const { client, bucket } = b2();
	const { UploadId } = await client.send(
		new CreateMultipartUploadCommand({
			Bucket: bucket,
			Key: key,
			ContentType: type,
		}),
	);
	if (!UploadId) throw new Error("B2 did not start the upload");
	return UploadId;
}

export async function listB2Parts(key: string, uploadId: string) {
	const { client, bucket } = b2();
	const result = await client.send(
		new ListPartsCommand({
			Bucket: bucket,
			Key: key,
			UploadId: uploadId,
		}),
	);
	// Each upload is capped below the first 1000-part response.
	if (result.IsTruncated) throw new Error("Unexpected number of B2 parts");
	return result.Parts ?? [];
}

export function signB2Part(
	key: string,
	uploadId: string,
	number: number,
	size: number,
) {
	const { client, bucket } = b2();
	return getSignedUrl(
		client,
		new UploadPartCommand({
			Bucket: bucket,
			Key: key,
			UploadId: uploadId,
			PartNumber: number,
			ContentLength: size,
		}),
		{ expiresIn: 20 * 60, signableHeaders: new Set(["content-length"]) },
	);
}

export async function completeB2Video(
	key: string,
	uploadId: string,
	parts: { PartNumber: number; ETag: string }[],
) {
	const { client, bucket } = b2();
	await client.send(
		new CompleteMultipartUploadCommand({
			Bucket: bucket,
			Key: key,
			UploadId: uploadId,
			MultipartUpload: { Parts: parts },
		}),
	);
}

export async function headB2Video(key: string) {
	const { client, bucket } = b2();
	try {
		return await client.send(
			new HeadObjectCommand({ Bucket: bucket, Key: key }),
		);
	} catch (error) {
		if (status(error) === 404) return null;
		throw error;
	}
}

export async function removeB2Video(key: string, uploadId?: string | null) {
	const { client, bucket } = b2();
	if (uploadId) {
		await client
			.send(
				new AbortMultipartUploadCommand({
					Bucket: bucket,
					Key: key,
					UploadId: uploadId,
				}),
			)
			.catch((error: unknown) => {
				if (status(error) !== 404) throw error;
			});
	}
	const stored = await headB2Video(key);
	if (!stored) return;
	if (!stored.VersionId)
		throw new Error("B2 did not return the object's version");
	await client.send(
		new DeleteObjectCommand({
			Bucket: bucket,
			Key: key,
			VersionId: stored.VersionId,
		}),
	);
}

export function signB2Playback(key: string) {
	const { client, bucket } = b2();
	return getSignedUrl(
		client,
		new GetObjectCommand({ Bucket: bucket, Key: key }),
		{
			expiresIn: 3600,
		},
	);
}
