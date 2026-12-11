import { z } from "zod";

export const presetChatWallpapers = [
	"plain",
	"tide",
	"dusk",
	"sand",
	"aurora",
	"clay",
	"moss",
	"ink",
	"drift",
	"hearts",
	"stars",
	"bubbles",
	"fireflies",
	"haze",
] as const;
export const chatWallpapers = [...presetChatWallpapers, "photo"] as const;
export const WALLPAPER_DIM_MAX = 0.7;
export const wallpaperPhotoMaxBytes = 3 * 1024 * 1024;

export const chatBackgroundMetadata = {
	style: true,
	dim: true,
	photoId: true,
} as const;

export type ChatBackgroundMetadata = {
	style: string;
	dim: number | null;
	photoId: string | null;
};

const chat = z.object({ chatId: z.string().min(1) });

export const setChatBackgroundSchema = z.union([
	chat.extend({ style: z.enum(["theme", ...presetChatWallpapers]) }),
	chat.extend({
		photoId: z.uuid(),
		dim: z.number().min(0).max(WALLPAPER_DIM_MAX),
	}),
]);

export type ChatBackgroundChange =
	| Omit<
			Extract<z.infer<typeof setChatBackgroundSchema>, { style: string }>,
			"chatId"
	  >
	| Omit<
			Extract<z.infer<typeof setChatBackgroundSchema>, { dim: number }>,
			"chatId"
	  >;

export function chatWallpaperPhotoPath(chatId: string, photoId: string) {
	return `/api/chat/wallpaper/${encodeURIComponent(chatId)}?v=${encodeURIComponent(photoId)}`;
}
