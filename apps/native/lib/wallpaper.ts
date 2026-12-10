import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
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

/** Picks a photo and keeps a private copy in the app's documents, so it survives the library changing. */
export async function pickWallpaperPhoto(): Promise<
	{ uri: string; thumbhash?: string } | { error: string } | null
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
	if (!asset) return null;
	const directory = folder();
	directory.create({ idempotent: true, intermediates: true });
	const extension = /\.png$/i.test(asset.uri) ? "png" : "jpg";
	const target = new File(directory, `${Crypto.randomUUID()}.${extension}`);
	await new File(asset.uri).copy(target);
	// Keep a tiny preview in preferences so a cold open can paint before decoding.
	const thumbhash = await Image.loadAsync(target.uri, {
		maxWidth: 100,
		maxHeight: 100,
	})
		.then((thumbnail) => Image.generateThumbhashAsync(thumbnail))
		.catch(() => undefined);
	warmWallpaperPhoto(target.uri);
	return { uri: target.uri, thumbhash };
}

/** Removes a wallpaper copy this app made; anything else is left alone. */
export function deleteWallpaperPhoto(uri: string | undefined) {
	const photo = privateWallpaperUri(uri);
	if (!photo) return;
	wallpaperCache.forget(photo);
	try {
		const file = new File(photo);
		if (file.exists) file.delete();
	} catch {
		// Already gone.
	}
}
