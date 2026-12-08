import type { MessageFull } from "@wave/db";
import {
	MEDIA_TYPES,
	type MediaType,
	VIDEO_UPLOAD_PART_BYTES,
	validateMedia,
	videoUploadPart,
} from "@wave/db/schemas/media.schemas";
import type { VoiceShape } from "@wave/db/schemas/voice";
import { requestRecordingPermissionsAsync } from "expo-audio";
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
};

type PickResult = { media: PickedMedia } | { error: string } | null;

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

function mediaType(asset: ImagePicker.ImagePickerAsset) {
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
		quality: 1,
		// Ask iOS for formats that play on more devices.
		preferredAssetRepresentationMode: gifOnly
			? ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current
			: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
		videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080,
	});
	return readPickerResult(result, gifOnly);
}

export async function captureMedia(
	kind: "photo" | "video",
): Promise<PickResult> {
	const video = kind === "video";
	if (Platform.OS !== "web") {
		const permission = await ImagePicker.requestCameraPermissionsAsync();
		if (!permission.granted)
			return { error: "Allow camera access in Settings to use the camera." };
		if (video && !(await requestRecordingPermissionsAsync()).granted)
			return {
				error:
					"Allow microphone access in Settings to record video with sound.",
			};
	}
	const result = await ImagePicker.launchCameraAsync({
		mediaTypes: video ? ["videos"] : ["images"],
		cameraType: ImagePicker.CameraType.back,
		quality: 0.85,
		...(video && {
			videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
			videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
		}),
	});
	return readPickerResult(result);
}

function readPickerResult(
	result: ImagePicker.ImagePickerResult,
	gifOnly = false,
): PickResult {
	const asset = result.canceled ? null : result.assets[0];
	if (!asset) return null;
	const type = mediaType(asset);
	if (gifOnly && type !== "image/gif")
		return { error: "Choose an animated GIF from your library." };
	const size =
		asset.fileSize ??
		asset.file?.size ??
		(Platform.OS === "web" ? undefined : new LocalFile(asset.uri).size);
	const error = validateMedia({ type, size: size ?? 1 });
	if (error) return { error };
	const validType = type as MediaType;
	return {
		media: {
			uri: asset.uri,
			name: asset.fileName || `upload.${MEDIA_TYPES[validType]}`,
			type: validType,
			kind: validType.startsWith("image/") ? "image" : "video",
			file: asset.file,
			durationMs: asset.duration ?? undefined,
			size,
		},
	};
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
