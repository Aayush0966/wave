import type { MessageFull } from "@wave/db";
import {
	type DirectVideoPlan,
	directVideoPart,
	isB2Media,
	videoUploadStorage,
} from "@wave/db/schemas/direct-video";
import {
	MEDIA_TYPES,
	type MediaType,
	VIDEO_UPLOAD_PART_BYTES,
	validateMedia,
	videoUploadPart,
} from "@wave/db/schemas/media.schemas";
import type { VoiceShape } from "@wave/db/schemas/voice";
import { isRunningInExpoGo } from "expo";
import { File as LocalFile, Paths, UploadType } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { authHeaders } from "./auth-client";
import { deserializeMessage } from "./deserialize-message";
import { env } from "./env";

export type PickedMedia = {
	uri: string;
	name: string;
	type: MediaType;
	kind: "image" | "video" | "audio";
	file?: File;
	gifId?: string;
	voice?: VoiceShape;
	durationMs?: number;
	size?: number;
	cameraVideo?: boolean;
};

type PickResult = { media: PickedMedia; medias: PickedMedia[] } | { error: string } | null;
type SelectedAsset = Pick<
	ImagePicker.ImagePickerAsset,
	"uri" | "fileName" | "mimeType" | "fileSize" | "file" | "duration"
>;

const EXTENSION_TYPES: Record<string, MediaType> = Object.fromEntries(
	Object.entries(MEDIA_TYPES).map(([mime, extension]) => [
		extension,
		mime as MediaType,
	]),
);
EXTENSION_TYPES.jpeg = "image/jpeg";

// Leave space for the multipart envelope on Wave's production upload route.
const hostedUploadTarget = VIDEO_UPLOAD_PART_BYTES;

async function isStillPng(file: LocalFile) {
	const handle = file.open();
	try {
		let offset = 8; // PNG signature
		for (let count = 0; count < 64; count++) {
			handle.offset = offset;
			const bytes = await handle.readBytes(8);
			if (bytes.length < 8) return false;
			const chunk = String.fromCharCode(...bytes.subarray(4));
			if (chunk === "acTL") return false;
			if (chunk === "IDAT") return true;
			offset +=
				new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0) + 12;
			if (offset >= file.size) return false;
		}
		return false;
	} finally {
		handle.close();
	}
}

async function preparePhoto(file: LocalFile, type: MediaType) {
	const jpeg = type === "image/jpeg" && file.size > 768 * 1024;
	const png = type === "image/png" && file.size > hostedUploadTarget;
	if (!jpeg && !png) return file;
	try {
		if (png && !(await isStillPng(file))) return file;
		// Load only when needed so older builds without the native module can still send originals.
		const { ImageManipulator, SaveFormat } = await import(
			"expo-image-manipulator"
		);
		const limit = jpeg ? 1920 : 960;
		const context = ImageManipulator.manipulate(file.uri, {
			maxWidth: limit,
			maxHeight: limit,
		});
		try {
			const image = await context.renderAsync();
			try {
				const result = await image.saveAsync({
					format: jpeg ? SaveFormat.JPEG : SaveFormat.PNG,
					compress: 0.83,
				});
				const optimized = new LocalFile(result.uri);
				if (optimized.size > 0 && optimized.size < file.size) return optimized;
				discardTemporaryFile(optimized);
			} finally {
				image.release();
			}
		} finally {
			context.release();
		}
	} catch {
		// A failed encoder must not block a supported original file.
	}
	return file;
}

function discardTemporaryFile(file: LocalFile) {
	try {
		file.delete();
	} catch {
		// A temporary cache file may already have been removed by the OS.
	}
}

function mediaType(asset: SelectedAsset) {
	if (asset.mimeType && Object.hasOwn(MEDIA_TYPES, asset.mimeType))
		return asset.mimeType;
	const extension = (asset.fileName ?? asset.uri)
		.split("?")[0]
		?.split(".")
		.pop()
		?.toLowerCase();
	return (extension && EXTENSION_TYPES[extension]) || asset.mimeType || "";
}

/** Opens the library for one photo or video. Returns an error message when the file cannot be sent. */
export async function pickMedia(gifOnly = false): Promise<PickResult> {
	if (Platform.OS === "ios") {
		const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
		if (!permission.granted)
			return {
				error:
					"Allow photo library access in Settings to share photos and videos.",
			};
	}
	const result = await ImagePicker.launchImageLibraryAsync({
		mediaTypes: gifOnly ? ["images"] : ["images", "videos"],
		allowsMultipleSelection: !gifOnly,
		quality: 1,
		// Ask iOS for formats that play on more devices.
		preferredAssetRepresentationMode: gifOnly
			? ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current
			: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
		videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080,
	});
	const assets = result.assets ?? [];
	if (!assets.length) return null;
	const medias: PickedMedia[] = [];
	for (const asset of assets) {
		const picked = readSelectedMedia(asset, gifOnly);
		if ("error" in picked) return picked;
		medias.push(picked.media);
	}
	const [media] = medias;
	return media ? { media, medias } : null;
}

/** Capture files come from Wave's CameraView and live in the OS cache until sent. */
export function capturedMedia(
	uri: string,
	kind: "image" | "video",
	durationMs?: number,
): PickedMedia {
	const type =
		kind === "image"
			? "image/jpeg"
			: uri.toLowerCase().endsWith(".mov")
				? "video/quicktime"
				: "video/mp4";
	const size = new LocalFile(uri).size;
	const error = validatePickerMedia(type, size);
	if (error) throw new Error(error);
	return {
		uri,
		kind,
		type,
		size,
		durationMs,
		cameraVideo: kind === "video" || undefined,
		name: kind === "image" ? "Photo.jpg" : `Video.${MEDIA_TYPES[type]}`,
	};
}

function validatePickerMedia(type: string, size: number) {
	if (Object.hasOwn(MEDIA_TYPES, type) && type.startsWith("video/"))
		return videoUploadStorage(size)
			? null
			: size === 0
				? "The selected video is empty."
				: "Videos must be 512 MiB or smaller.";
	return validateMedia({ type, size });
}

export async function prepareVideoForChat(
	media: PickedMedia,
): Promise<PickedMedia> {
	// The camera already produces a chat-ready video profile. Avoid a second encode.
	if (
		media.kind !== "video" ||
		media.cameraVideo ||
		Platform.OS === "web" ||
		isRunningInExpoGo()
	)
		return media;
	const source = new LocalFile(media.uri);
	if (source.size <= VIDEO_UPLOAD_PART_BYTES) return media;
	try {
		const { getVideoMetaData, Video } = await import("react-native-compressor");
		const { width, height, duration } = await getVideoMetaData(media.uri);
		const largest = Math.max(width, height);
		const shortest = Math.min(width, height);
		const scale = Math.min(1, 1920 / largest, 1080 / shortest);
		const sourceBitrate = (source.size * 8) / duration;
		const targetBitrate = shortest * scale >= 960 ? 7_000_000 : 4_500_000;
		if (
			!Number.isFinite(scale) ||
			scale <= 0 ||
			!Number.isFinite(sourceBitrate) ||
			(scale === 1 && sourceBitrate <= targetBitrate * 1.2)
		)
			return media;

		const uri = await Video.compress(media.uri, {
			compressionMethod: "manual",
			maxSize: Math.floor(largest * scale),
			bitrate: Math.floor(Math.min(sourceBitrate * 0.8, targetBitrate)),
			minimumFileSizeForCompress: 0,
			preserveMetadata: false,
		});
		if (!uri || uri === media.uri) return media;
		const optimized = new LocalFile(uri);
		if (!(optimized.size > 0 && optimized.size < source.size)) {
			discardTemporaryFile(optimized);
			return media;
		}
		return {
			...media,
			uri,
			type: "video/mp4",
			size: optimized.size,
			name: media.name.replace(/(?:\.[^.]+)?$/, ".mp4"),
		};
	} catch {
		// A missing or unsupported hardware encoder can still send the original.
		return media;
	}
}

export function readSelectedMedia(
	asset: SelectedAsset,
	gifOnly = false,
): Exclude<PickResult, null> {
	const type = mediaType(asset);
	if (gifOnly && type !== "image/gif")
		return { error: "Choose an animated GIF from your library." };
	const size =
		asset.fileSize ??
		asset.file?.size ??
		(Platform.OS === "web" ? undefined : new LocalFile(asset.uri).size);
	const error = validatePickerMedia(type, size ?? 1);
	if (error) return { error };
	const validType = type as MediaType;
	const media: PickedMedia = {
			uri: asset.uri,
			name: asset.fileName || `upload.${MEDIA_TYPES[validType]}`,
			type: validType,
			kind: validType.startsWith("image/") ? "image" : "video",
			file: asset.file,
			durationMs: asset.duration ?? undefined,
			size,
	};
	return { media, medias: [media] };
}

export async function uploadMedia(
	{
		media,
		chatId,
		content,
		clientMessageId,
		replyToId,
	}: {
		media: PickedMedia;
		chatId: string;
		content: string;
		clientMessageId: string;
		replyToId?: string;
	},
	canUpload = () => true,
): Promise<MessageFull> {
	const assertActive = () => {
		if (!canUpload()) throw new Error("The active session changed");
	};
	assertActive();
	const url = `${env.serverUrl}/api/chat/media`;
	const parameters = {
		chatId,
		content,
		clientMessageId,
		...(replyToId && { replyToId }),
		...(media.voice && { voice: JSON.stringify(media.voice) }),
	};
	if (media.gifId) {
		const form = new FormData();
		for (const [key, value] of Object.entries(parameters))
			form.append(key, value);
		form.append("gifId", media.gifId);
		const response = await fetch(url, {
			method: "POST",
			body: form,
			credentials: "include",
			headers:
				Platform.OS === "web"
					? {}
					: { ...authHeaders(), "x-wave-client": "native" },
		});
		return readUploadResponse(response.status, await response.text());
	}
	if (Platform.OS !== "web") {
		const original = new LocalFile(media.uri);
		if (media.kind === "video" && original.size > VIDEO_UPLOAD_PART_BYTES) {
			const storage = videoUploadStorage(original.size);
			if (!storage)
				throw new MediaUploadError(413, "Videos must be 512 MiB or smaller.");
			if (storage !== "legacy")
				return uploadDirectVideo(
					url,
					media,
					original,
					parameters,
					assertActive,
				);
			return uploadVideoParts({
				url,
				media,
				original,
				parameters,
				assertActive,
			});
		}
		const file = await preparePhoto(original, media.type);
		try {
			assertActive();
			const response = await file.upload(url, {
				uploadType: UploadType.MULTIPART,
				fieldName: "file",
				mimeType: media.type,
				parameters,
				headers: { ...authHeaders(), "x-wave-client": "native" },
				sessionType: "foreground",
			});
			return readUploadResponse(response.status, response.body);
		} finally {
			if (file !== original) discardTemporaryFile(file);
		}
	}
	const file = media.file ?? (await (await fetch(media.uri)).blob());
	if (media.kind === "video" && file.size > VIDEO_UPLOAD_PART_BYTES) {
		const storage = videoUploadStorage(file.size);
		if (storage === "cloudinary")
			return uploadDirectVideo(url, media, file, parameters, assertActive);
		if (!storage || storage === "b2")
			throw new MediaUploadError(
				413,
				"Open Wave on your phone to send a video this large.",
			);
		return uploadVideoParts({
			url,
			media,
			original: file,
			parameters,
			assertActive,
		});
	}
	const form = new FormData();
	form.append("file", file.slice(0, file.size, media.type), media.name);
	for (const [key, value] of Object.entries(parameters))
		form.append(key, value);
	assertActive();
	const response = await fetch(url, {
		method: "POST",
		body: form,
		credentials: "include",
	});
	return readUploadResponse(response.status, await response.text());
}

async function directRequest(
	url: string,
	method: "POST" | "PATCH" | "DELETE",
	data: object,
) {
	const response = await fetch(`${url}/direct`, {
		method,
		body: JSON.stringify(data),
		credentials: Platform.OS === "web" ? "same-origin" : "omit",
		headers: {
			"Content-Type": "application/json",
			...(Platform.OS !== "web" && {
				...authHeaders(),
				"x-wave-client": "native",
			}),
		},
	});
	const body =
		response.status === 204 ? null : await response.json().catch(() => null);
	if (!response.ok)
		throw new MediaUploadError(
			response.status,
			body?.error || "Video storage is unavailable. Try again.",
		);
	return body;
}

export async function cancelDirectVideoUpload(
	chatId: string,
	clientMessageId: string,
) {
	await directRequest(`${env.serverUrl}/api/chat/media`, "DELETE", {
		chatId,
		clientMessageId,
	});
}

async function uploadDirectVideo(
	url: string,
	media: PickedMedia,
	original: LocalFile | Blob,
	parameters: Record<string, string>,
	assertActive: () => void,
): Promise<MessageFull> {
	const start = (): Promise<DirectVideoPlan> => {
		assertActive();
		return directRequest(url, "POST", {
			...parameters,
			fileName: media.name,
			fileSize: original.size,
			mimeType: media.type,
		});
	};
	let plan = await start();
	if (plan.status === "saved")
		return readUploadResponse(200, JSON.stringify(plan.message));

	const parts: Record<string, string> = {};
	if (plan.status === "upload" && plan.storage === "cloudinary") {
		assertActive();
		let status: number;
		if (original instanceof LocalFile) {
			const result = await original.upload(plan.url, {
				uploadType: UploadType.MULTIPART,
				fieldName: "file",
				mimeType: media.type,
				parameters: plan.fields,
				sessionType: "foreground",
			});
			status = result.status;
		} else {
			const form = new FormData();
			form.append("file", original, media.name);
			for (const [key, value] of Object.entries(plan.fields))
				form.append(key, value);
			status = (await fetch(plan.url, { method: "POST", body: form })).status;
		}
		// A lost response can leave an already-uploaded private object.
		if (status === 413)
			throw new MediaUploadError(413, "Cloudinary rejected the video size.");
	} else if (plan.status === "upload") {
		if (!(original instanceof LocalFile))
			throw new Error("B2 requires a native file.");
		const handle = original.open();
		const temporary = new LocalFile(
			Paths.cache,
			`direct-${parameters.clientMessageId}.part`,
		);
		try {
			for (
				let grant = 0;
				plan.status === "upload" && plan.storage === "b2";
				grant++
			) {
				const current = plan;
				try {
					for (const { number, url: partUrl } of current.parts) {
						const part = directVideoPart(original.size, number);
						if (!part) throw new Error("Invalid video part.");
						assertActive();
						handle.offset = part.offset;
						const bytes = await handle.readBytes(part.size);
						if (bytes.length !== part.size)
							throw new Error("Could not read the video file.");
						temporary.write(bytes);
						parts[number] = await retryVideoPart(async () => {
							assertActive();
							const response = await temporary.upload(partUrl, {
								httpMethod: "PUT",
								uploadType: UploadType.BINARY_CONTENT,
								headers: { "Content-Length": String(part.size) },
								sessionType: "foreground",
							});
							const etag = Object.entries(response.headers).find(
								([key]) => key.toLowerCase() === "etag",
							)?.[1];
							if (response.status < 200 || response.status >= 300 || !etag) {
								const status = response.status >= 400 ? response.status : 502;
								throw new MediaUploadError(
									status,
									"Video upload paused. Tap to resume.",
								);
							}
							return etag;
						}, assertActive);
					}
					break;
				} catch (error) {
					assertActive();
					if (!(error instanceof MediaUploadError) || error.status !== 403)
						throw error;
					if (grant > 0)
						throw new MediaUploadError(503, "Upload paused. Tap to resume.");
					plan = await start(); // Refresh expired part URLs and keep the parts B2 already has.
					if (plan.status === "saved")
						return readUploadResponse(200, JSON.stringify(plan.message));
				}
			}
		} finally {
			handle.close();
			discardTemporaryFile(temporary);
		}
	}
	assertActive();
	const saved = await directRequest(url, "PATCH", {
		uploadId: plan.uploadId,
		parts,
	});
	return readUploadResponse(201, JSON.stringify(saved));
}

async function retryVideoPart<T>(
	upload: () => Promise<T>,
	assertActive: () => void,
) {
	for (let attempt = 0; ; attempt++) {
		assertActive();
		try {
			return await upload();
		} catch (error) {
			assertActive();
			if (
				attempt === 2 ||
				(error instanceof MediaUploadError &&
					error.status < 500 &&
					error.status !== 429 &&
					error.status !== 408)
			)
				throw error;
			await new Promise((resolve) => setTimeout(resolve, 600 * 2 ** attempt));
		}
	}
}

async function uploadVideoParts({
	url,
	media,
	original,
	parameters,
	assertActive,
}: {
	url: string;
	media: PickedMedia;
	original: LocalFile | Blob;
	parameters: Record<string, string>;
	assertActive: () => void;
}) {
	const total = original.size;
	const error = validateMedia({ type: media.type, size: total });
	if (error) throw new MediaUploadError(413, error);

	const local = Platform.OS !== "web" && original instanceof LocalFile;
	const temporary = local
		? new LocalFile(Paths.cache, `video-${parameters.clientMessageId}.part`)
		: null;
	const handle = local ? original.open() : null;
	try {
		for (let index = 0; ; index++) {
			const part = videoUploadPart(total, index);
			if (!part) throw new Error("Invalid video upload part.");
			const fields = {
				...parameters,
				totalBytes: String(total),
				partIndex: String(index),
			};
			assertActive();
			let status: number;
			let body: string;
			if (temporary && handle) {
				handle.offset = part.offset;
				temporary.write(await handle.readBytes(part.size));
				assertActive();
				const response = await temporary.upload(url, {
					httpMethod: "PUT",
					uploadType: UploadType.MULTIPART,
					fieldName: "file",
					mimeType: media.type,
					parameters: fields,
					headers: { ...authHeaders(), "x-wave-client": "native" },
					sessionType: "foreground",
				});
				({ status, body } = response);
			} else {
				const form = new FormData();
				form.append(
					"file",
					original.slice(part.offset, part.offset + part.size, media.type),
					media.name,
				);
				for (const [key, value] of Object.entries(fields))
					form.append(key, value);
				const response = await fetch(url, {
					method: "PUT",
					body: form,
					credentials: "include",
				});
				status = response.status;
				body = await response.text();
			}
			if (status === 405) {
				throw new MediaUploadError(
					status,
					"Large video uploads are temporarily unavailable. Try again later.",
				);
			}
			if (status !== 204 || part.last) return readUploadResponse(status, body);
		}
	} finally {
		handle?.close();
		if (temporary) discardTemporaryFile(temporary);
	}
}

export class MediaUploadError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}

function readUploadResponse(status: number, body: string): MessageFull {
	if (status < 200 || status >= 300) {
		let error: string | undefined;
		try {
			error = JSON.parse(body)?.error;
		} catch {
			// An upstream proxy can return an error page instead of JSON.
		}
		throw new MediaUploadError(
			status,
			error ||
				(status === 413
					? "This file is too large to upload. Choose a smaller file."
					: "Upload failed. Please try again."),
		);
	}
	return deserializeMessage(JSON.parse(body));
}

/** Chat media is private: requests carry the session and resolve against the server. */
export function mediaSource(attachmentUrl: string) {
	return { uri: `${env.serverUrl}${attachmentUrl}`, headers: authHeaders() };
}

/** The B2 player receives only a presigned URL, never the Wave session cookie. */
export async function videoPlaybackUri(url: string, signal: AbortSignal) {
	if (!isB2Media(url)) return mediaSource(url);
	const response = await fetch(`${env.serverUrl}${url}?playback=1`, {
		headers: authHeaders(),
		credentials: Platform.OS === "web" ? "same-origin" : "omit",
		redirect: "error",
		signal,
	});
	if (!response.ok) throw new Error("Could not load the video.");
	const { url: signed } = await response.json();
	const location = new URL(signed);
	if (
		location.protocol !== "https:" ||
		!location.hostname.endsWith(".backblazeb2.com")
	)
		throw new Error("Could not load the video.");
	return { uri: location.href };
}
