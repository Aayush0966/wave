import type { MessageFull } from "@wave/db";
import type { StickerShape } from "@wave/db/schemas/together.schemas";
import { useChatStore } from "@wave/state";
import * as Crypto from "expo-crypto";
import { File as LocalFile, UploadType } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { apiClient } from "./api-client";
import { authHeaders } from "./auth-client";
import { deserializeMessage } from "./deserialize-message";
import { env } from "./env";
import { haptics } from "./haptics";
import { toast } from "./toast";

export type LibrarySticker = { id: string; imageUrl: string };
export type StickerSource = { uri: string; type: string; file?: File };

const SOURCE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Opens the library with a square crop, so the sticker frames exactly what was chosen. */
export async function pickStickerPhoto(): Promise<
	StickerSource | { error: string } | null
> {
	if (Platform.OS !== "web") {
		const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
		if (!permission.granted)
			return {
				error: "Allow photo library access in Settings to make stickers.",
			};
	}
	const result = await ImagePicker.launchImageLibraryAsync({
		mediaTypes: ["images"],
		allowsEditing: true,
		aspect: [1, 1],
		quality: 0.9,
		preferredAssetRepresentationMode:
			ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
	});
	const asset = result.canceled ? null : result.assets[0];
	if (!asset) return null;
	const type =
		asset.mimeType && SOURCE_TYPES.has(asset.mimeType)
			? asset.mimeType
			: /\.png$/i.test(asset.uri)
				? "image/png"
				: "image/jpeg";
	return { uri: asset.uri, type, file: asset.file };
}

function readResponse(status: number, body: string): LibrarySticker {
	let parsed: { error?: string; id?: string; imageUrl?: string } | null = null;
	try {
		parsed = JSON.parse(body);
	} catch {
		// An upstream proxy can return an error page instead of JSON.
	}
	if (status < 200 || status >= 300 || !parsed?.id || !parsed.imageUrl)
		throw new Error(
			parsed?.error ||
				(status === 413
					? "Choose a photo under 12 MB."
					: "Could not make this sticker. Please try again."),
		);
	return { id: parsed.id, imageUrl: parsed.imageUrl };
}

/** Uploads the photo; the server cuts the shape and adds it to your library. */
export async function createSticker(
	source: StickerSource,
	shape: StickerShape,
): Promise<LibrarySticker> {
	const url = `${env.serverUrl}/api/chat/stickers`;
	if (Platform.OS !== "web") {
		const response = await new LocalFile(source.uri).upload(url, {
			uploadType: UploadType.MULTIPART,
			fieldName: "file",
			mimeType: source.type,
			parameters: { shape },
			headers: { ...authHeaders(), "x-wave-client": "native" },
			sessionType: "foreground",
		});
		return readResponse(response.status, response.body);
	}
	const form = new FormData();
	form.append(
		"file",
		source.file ??
			new File([await (await fetch(source.uri)).blob()], "sticker", {
				type: source.type,
			}),
	);
	form.append("shape", shape);
	const response = await fetch(url, {
		method: "POST",
		body: form,
		credentials: "include",
	});
	return readResponse(response.status, await response.text());
}

/** Shows the sticker at once, then confirms it with the server. */
export async function sendSticker({
	chatId,
	senderId,
	sticker,
	reply,
}: {
	chatId: string;
	senderId: string;
	sticker: LibrarySticker;
	reply: MessageFull | null;
}) {
	const clientMessageId = Crypto.randomUUID();
	const tempId = `temp-${clientMessageId}`;
	const now = new Date();
	haptics.send();
	useChatStore.getState().sendMessage({
		id: tempId,
		chatId,
		senderId,
		clientMessageId,
		content: null,
		callStatus: null,
		callKind: null,
		callDurationSeconds: null,
		messageType: "STICKER",
		messageStatus: "PENDING",
		deliveredAt: null,
		createdAt: now,
		updatedAt: now,
		seenBy: [],
		reacts: [],
		deletedBy: [],
		MessageAttachment: [
			{
				id: tempId,
				messageId: tempId,
				attachmentUrl: sticker.imageUrl,
				durationMs: null,
				waveform: [],
				storage: null,
				objectKey: null,
				sizeBytes: null,
				mimeType: null,
			},
		],
		editedAt: null,
		replyToId: reply?.id ?? null,
		replyTo: reply,
	});
	if (reply) useChatStore.getState().setReplyDraft(chatId, null);
	try {
		const saved = await apiClient.sticker.send.mutate({
			chatId,
			stickerId: sticker.id,
			clientMessageId,
			replyToId: reply?.id,
		});
		const message = deserializeMessage(saved);
		useChatStore.getState().replaceMessage(message, tempId);
		useChatStore.getState().incrementUnreadCount(chatId, 0, message);
	} catch (error) {
		useChatStore.getState().removePendingMessage(tempId);
		toast.error(
			error instanceof Error ? error.message : "Could not send the sticker.",
		);
	}
}
