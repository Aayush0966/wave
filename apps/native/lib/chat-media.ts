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

const EXTENSION_TYPES: Record<string, MediaType> = Object.fromEntries(
	Object.entries(MEDIA_TYPES).map(([mime, extension]) => [
		extension,
		mime as MediaType,
	]),
);
EXTENSION_TYPES.jpeg = "image/jpeg";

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
export async function pickMedia(
	gifOnly = false,
): Promise<{ media: PickedMedia } | { error: string } | null> {
	const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
	if (!permission.granted)
		return {
			error:
				"Allow photo library access in Settings to share photos and videos.",
		};
	const result = await ImagePicker.launchImageLibraryAsync({
		mediaTypes: gifOnly ? ["images"] : ["images", "videos"],
		quality: 1,
		// Asks iOS to hand over JPEG and MP4 instead of HEIC and MOV, which the server cannot accept.
		preferredAssetRepresentationMode: gifOnly
			? ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current
			: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
		videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080,
	});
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

export async function uploadMedia({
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
}): Promise<MessageFull> {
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
		const response = await new LocalFile(media.uri).upload(url, {
			uploadType: UploadType.MULTIPART,
			fieldName: "file",
			mimeType: media.type,
			parameters,
			headers: { ...authHeaders(), "x-wave-client": "native" },
			sessionType: "foreground",
		});
		return readUploadResponse(response.status, response.body);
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
	const response = await fetch(url, {
		method: "POST",
		body: form,
		credentials: "include",
	});
	return readUploadResponse(response.status, await response.text());
}

function readUploadResponse(status: number, body: string): MessageFull {
	if (status < 200 || status >= 300) {
		let error: string | undefined;
		try {
			error = JSON.parse(body)?.error;
		} catch {
			// An upstream proxy can return an error page instead of JSON.
		}
		throw new Error(error || "Upload failed. Please try again.");
	}
	return deserializeMessage(JSON.parse(body));
}

/** Chat media is private: requests carry the session and resolve against the server. */
export function mediaSource(attachmentUrl: string) {
	return { uri: `${env.serverUrl}${attachmentUrl}`, headers: authHeaders() };
}
