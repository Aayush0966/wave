import { requireOptionalNativeModule } from "expo";
import { File } from "expo-file-system";
import { TurboModuleRegistry } from "react-native";
import type { PhotoSticker } from "./camera-capture";
import type { StickerModelProbe } from "./sticker-cutout-model";

export const cameraEditor = requireOptionalNativeModule<{
	decoratePhoto(
		uri: string,
		stickers: Omit<PhotoSticker, "id">[],
	): Promise<string>;
	prepareStickerCutout?(): Promise<StickerModelProbe>;
	cutoutSticker?(uri: string): Promise<string>;
	removeVideoAudio(uri: string): Promise<string>;
}>("WaveMediaEdit");

export const canRenderCameraStickers =
	!!cameraEditor || !!requireOptionalNativeModule("ExpoDomWebViewModule");
export const canMuteCameraVideo =
	!!cameraEditor || !!TurboModuleRegistry.get("NitroModules");

export function deleteCapture(uri: string) {
	try {
		new File(uri).delete();
	} catch {}
}

export async function muteCameraVideo(uri: string) {
	if (cameraEditor) return cameraEditor.removeVideoAudio(uri);
	// Older APKs already include the compressor. Never return the audio-bearing source.
	const { Video } = await import("react-native-compressor");
	const silent = await Video.compress(uri, {
		compressionMethod: "manual",
		maxSize: 1920,
		bitrate: 8_000_000,
		minimumFileSizeForCompress: 0,
		stripAudio: true,
		preserveMetadata: false,
	});
	if (!silent || silent === uri)
		throw new Error("Couldn’t remove the sound. Try again.");
	return silent;
}
