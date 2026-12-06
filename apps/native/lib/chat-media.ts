import type { MessageFull } from "@wave/db";
import {
	MEDIA_TYPES,
	type MediaType,
	validateMedia,
} from "@wave/db/schemas/media.schemas";
import type { VoiceShape } from "@wave/db/schemas/voice";
import { File as LocalFile, UploadType } from "expo-file-system";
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
const hostedUploadTarget = 4 * 1024 * 1024;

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
				discardOptimizedPhoto(optimized);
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

function discardOptimizedPhoto(file: LocalFile) {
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
	if (Platform.OS !== "web") {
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
		// Asks iOS to hand over JPEG and MP4 instead of HEIC and MOV, which the server cannot accept.
		preferredAssetRepresentationMode: gifOnly
			? ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current
			: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
		videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080,
	});
	return readPickerResult(result, gifOnly);
}

export async function capturePhoto(): Promise<PickResult> {
	if (Platform.OS !== "web") {
		const permission = await ImagePicker.requestCameraPermissionsAsync();
		if (!permission.granted)
			return { error: "Allow camera access in Settings to take a photo." };
	}
	const result = await ImagePicker.launchCameraAsync({
		mediaTypes: ["images"],
		cameraType: ImagePicker.CameraType.back,
		quality: 0.85,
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
	// Unknown sizes pass here; the server enforces the limit either way.
	const error = validateMedia({ type, size: asset.fileSize ?? 1 });
	if (error) return { error };
	const validType = type as MediaType;
	return {
		media: {
			uri: asset.uri,
			name: asset.fileName || `upload.${MEDIA_TYPES[validType]}`,
			type: validType,
			kind: validType.startsWith("image/") ? "image" : "video",
			file: asset.file,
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
			if (file !== original) discardOptimizedPhoto(file);
		}
	}
	const file = media.file;
	const form = new FormData();
	form.append(
		"file",
		file?.type === media.type
			? file
			: new File(
					[file ?? (await (await fetch(media.uri)).blob())],
					media.name,
					{ type: media.type },
				),
	);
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
