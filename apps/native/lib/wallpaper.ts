import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

const folder = () => new Directory(Paths.document, "wallpapers");

/** Picks a photo and keeps a private copy in the app's documents, so it survives the library changing. */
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
	if (!asset) return null;
	const directory = folder();
	directory.create({ idempotent: true, intermediates: true });
	const extension = /\.png$/i.test(asset.uri) ? "png" : "jpg";
	const target = new File(directory, `${Crypto.randomUUID()}.${extension}`);
	await new File(asset.uri).copy(target);
	return { uri: target.uri };
}

/** Removes a wallpaper copy this app made; anything else is left alone. */
export function deleteWallpaperPhoto(uri: string | undefined) {
	if (!uri || Platform.OS === "web") return;
	try {
		const file = new File(uri);
		if (file.uri.startsWith(folder().uri) && file.exists) file.delete();
	} catch {
		// Already gone.
	}
}
