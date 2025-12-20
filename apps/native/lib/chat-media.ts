import type { MessageFull } from "@wave/db";
import {
	MEDIA_TYPES,
	type MediaType,
	validateMedia,
} from "@wave/db/schemas/media.schemas";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { authHeaders } from "./auth-client";
import { deserializeMessage } from "./deserialize-message";
import { env } from "./env";

export type PickedMedia = {
	uri: string;
	name: string;
	type: MediaType;
	kind: "image" | "video";
	width: number;
	height: number;
};

const EXTENSION_TYPES: Record<string, MediaType> = Object.fromEntries(
	Object.entries(MEDIA_TYPES).map(([mime, extension]) => [
		extension,
		mime as MediaType,
	]),
);
EXTENSION_TYPES.jpeg = "image/jpeg";

function mediaType(asset: ImagePicker.ImagePickerAsset) {
	if (asset.mimeType && asset.mimeType in MEDIA_TYPES) return asset.mimeType;
	const extension = (asset.fileName ?? asset.uri)
		.split("?")[0]
		?.split(".")
		.pop()
		?.toLowerCase();
	return (extension && EXTENSION_TYPES[extension]) || asset.mimeType || "";
}

/** Opens the library for one photo or video. Returns an error message when the file cannot be sent. */
export async function pickMedia(): Promise<
	{ media: PickedMedia } | { error: string } | null
> {
	const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
	if (!permission.granted)
		return {
			error:
				"Allow photo library access in Settings to share photos and videos.",
		};
	const result = await ImagePicker.launchImageLibraryAsync({
		mediaTypes: ["images", "videos"],
		quality: 0.85,
		// Asks iOS to hand over JPEG and MP4 instead of HEIC and MOV, which the server cannot accept.
		preferredAssetRepresentationMode:
			ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
		videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080,
	});
	const asset = result.canceled ? null : result.assets[0];
	if (!asset) return null;
	const type = mediaType(asset);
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
			width: asset.width,
			height: asset.height,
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
	const form = new FormData();
	form.append(
		"file",
		Platform.OS === "web"
			? new File([await (await fetch(media.uri)).blob()], media.name, {
					type: media.type,
				})
			: // React Native streams the file from its URI when given this shape.
				({
					uri: media.uri,
					name: media.name,
					type: media.type,
				} as unknown as Blob),
	);
	form.append("chatId", chatId);
	form.append("content", content);
	form.append("clientMessageId", clientMessageId);
	if (replyToId) form.append("replyToId", replyToId);
	const response = await fetch(`${env.serverUrl}/api/chat/media`, {
		method: "POST",
		body: form,
		credentials: "omit",
		headers: { ...authHeaders(), "x-wave-client": "native" },
	});
	if (!response.ok) {
		const body = await response.json().catch(() => null);
		throw new Error(body?.error || "Upload failed. Please try again.");
	}
	return deserializeMessage(await response.json());
}

/** Chat media is private: requests carry the session and resolve against the server. */
export function mediaSource(attachmentUrl: string) {
	return { uri: `${env.serverUrl}${attachmentUrl}`, headers: authHeaders() };
}
