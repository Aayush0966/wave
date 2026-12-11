import type { ChatBackgroundMetadata } from "@wave/db/schemas/chat-background";
import { Directory, File, Paths, UploadType } from "expo-file-system";
import { Image } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { authHeaders } from "./auth-client";
import { env } from "./env";
import { createWallpaperCache } from "./wallpaper-cache";

const folder = () => new Directory(Paths.document, "wallpapers");

/** Stored preferences refer only to immutable copies already in Wave's private documents. */
export function privateWallpaperUri(uri: string | undefined) {
	if (Platform.OS === "web" || !uri) return undefined;
	const prefix = `${folder().uri.replace(/\/$/, "")}/`;
	return uri.startsWith(prefix) &&
		/^[a-f0-9-]{36}\.(?:jpg|png)$/i.test(uri.slice(prefix.length))
		? uri
		: undefined;
}

export const wallpaperCache = createWallpaperCache((uri) =>
	Image.loadAsync(uri, { maxWidth: 1080, maxHeight: 1920 }),
);

export function warmWallpaperPhoto(
	uri: string | undefined,
	background = false,
) {
	const photo = privateWallpaperUri(uri);
	if (photo) void wallpaperCache.warm(photo, background);
}

/** The picker supplies a local URI; the upload never alters the library original. */
export async function pickWallpaperPhoto(): Promise<
	{ uri: string } | { error: string } | null
> {
	if (Platform.OS === "web")
		return { error: "Photo wallpapers are available in the Wave app." };
	const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
	if (!permission.granted)
		return { error: "Allow photo library access in Settings to use a photo." };
	const result = await ImagePicker.launchImageLibraryAsync({
		mediaTypes: ["images"],
		allowsEditing: true,
		aspect: [9, 16],
		quality: 0.85,
		preferredAssetRepresentationMode:
			ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
	});
	const asset = result.canceled ? null : result.assets[0];
	return asset ? { uri: asset.uri } : null;
}

export async function uploadWallpaperPhoto(
	chatId: string,
	uri: string,
	dim?: number,
): Promise<ChatBackgroundMetadata> {
	const source = await Image.loadAsync(uri, {
		maxWidth: 1080,
		maxHeight: 1920,
	});
	const context = ImageManipulator.manipulate(source);
	try {
		const image = await context.renderAsync();
		try {
			const { uri: compressed } = await image.saveAsync({
				format: SaveFormat.JPEG,
				compress: 0.85,
			});
			const file = new File(compressed);
			try {
				const path = `/api/chat/wallpaper/${encodeURIComponent(chatId)}`;
				const url = `${env.serverUrl}${path}${dim === undefined ? "" : `?dim=${dim}`}`;
				const response = await file.upload(url, {
					uploadType: UploadType.BINARY_CONTENT,
					headers: {
						...authHeaders(),
						"x-wave-client": "native",
						"Content-Type": "image/jpeg",
					},
					sessionType: "foreground",
				});
				let body: (ChatBackgroundMetadata & { error?: string }) | null;
				try {
					body = JSON.parse(response.body);
				} catch {
					body = null;
				}
				if (response.status !== 200 || !body?.photoId)
					throw new Error(body?.error ?? "Couldn’t share this background.");
				return body;
			} finally {
				try {
					file.delete();
				} catch {
					// The cache may have been purged while the upload was running.
				}
			}
		} finally {
			image.release();
		}
	} finally {
		context.release();
		source.release();
	}
}
