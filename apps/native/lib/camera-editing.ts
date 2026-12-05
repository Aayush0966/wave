import { requireOptionalNativeModule } from "expo";
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { TurboModuleRegistry } from "react-native";
import type { ClipRange, PhotoSticker } from "./camera-capture";
import { mediaSource } from "./chat-media";
import type { StickerModelProbe } from "./sticker-cutout-model";

export const cameraEditor = requireOptionalNativeModule<{
	videoFrame?(uri: string): Promise<{ width: number; height: number }>;
	editZoomedVideo?(
		uri: string,
		stickers: Omit<PhotoSticker, "id">[],
		startMs: number,
		endMs: number,
		muted: boolean,
		zoom: number,
	): Promise<string>;
	editVideo?(
		uri: string,
		stickers: Omit<PhotoSticker, "id">[],
		startMs: number,
		endMs: number,
		muted: boolean,
	): Promise<string>;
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

// Only local files cross the native export boundary. Keep authenticated
// downloads scoped to this export, including failed attempts.
export async function renderEdits(
	uri: string,
	video: boolean,
	stickers: PhotoSticker[],
	muted: boolean,
	range: ClipRange,
	renderPhoto: (
		uri: string,
		stickers: Omit<PhotoSticker, "id">[],
	) => Promise<string>,
	zoom = 1,
) {
	if (video && zoom === 1 && !stickers.length && !range.startMs && !range.endMs)
		return muted ? muteCameraVideo(uri) : undefined;
	if (!video && !stickers.length) return undefined;
	const local = new Map<string, File>();
	try {
		const layers = [];
		for (const { emoji, x, y, size, imageUri } of stickers) {
			if (!imageUri) {
				layers.push({ emoji, x, y, size });
				continue;
			}
			let file = local.get(imageUri);
			if (!file) {
				const source = mediaSource(imageUri);
				file = new File(Paths.cache, `wave-layer-${randomUUID()}.png`);
				local.set(imageUri, file);
				await File.downloadFileAsync(source.uri, file, {
					headers: source.headers,
				});
			}
			layers.push({ emoji, x, y, size, imageUri: file.uri });
		}
		if (!video) return await renderPhoto(uri, layers);
		if (!cameraEditor?.editVideo)
			throw new Error("Update Wave to export video edits.");
		if (zoom > 1) {
			if (!cameraEditor.editZoomedVideo)
				throw new Error("Update Wave to export zoomed videos.");
			return await cameraEditor.editZoomedVideo(
				uri,
				layers,
				range.startMs,
				range.endMs,
				muted,
				zoom,
			);
		}
		return await cameraEditor.editVideo(
			uri,
			layers,
			range.startMs,
			range.endMs,
			muted,
		);
	} finally {
		for (const file of local.values()) deleteCapture(file.uri);
	}
}
