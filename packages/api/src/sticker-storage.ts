import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
	STICKER_CANVAS,
	STICKER_SHAPE_PATHS,
} from "@wave/db/schemas/sticker-shapes";
import type { StickerShape } from "@wave/db/schemas/together.schemas";
import sharp from "sharp";
import {
	deleteMediaFromCloudinary,
	fetchMediaFromCloudinary,
	isCloudinaryConfigured,
	mediaDirectory,
	requireMediaBackendInProduction,
	uploadMediaToCloudinary,
} from "./media-storage";

export const STICKER_URL_PREFIX = "/api/chat/stickers/";
export const MAX_STICKER_SOURCE_BYTES = 12 * 1024 * 1024;
export const validStickerFilename = (filename: string) =>
	/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.webp$/.test(filename);
export const stickerFilename = (url: string) => {
	if (!url.startsWith(STICKER_URL_PREFIX)) return null;
	const filename = url.slice(STICKER_URL_PREFIX.length);
	return validStickerFilename(filename) ? filename : null;
};

const stickerDirectory = () => path.join(mediaDirectory(), "stickers");
const OUTLINE = 22;

/**
 * Cuts a photo into the chosen shape with a white die-cut border and a soft shadow,
 * the way a printed sticker looks. The crop follows the most detailed part of the photo.
 */
export async function renderSticker(
	source: Buffer,
	shape: StickerShape | "cutout",
) {
	const size = STICKER_CANVAS;
	if (shape === "cutout") {
		const image = sharp(source, { failOn: "error", limitInputPixels: 4e7 });
		const metadata = await image.metadata();
		if (metadata.format !== "png" || !metadata.hasAlpha) {
			throw new Error("Cutouts must be transparent PNGs.");
		}
		// Preserve the subjects and their alpha. Geometric stickers below have
		// an intentional opaque white backing that must not be applied here.
		return image
			.rotate()
			.resize(size, size, {
				fit: "contain",
				background: { r: 0, g: 0, b: 0, alpha: 0 },
			})
			.webp({ quality: 88, alphaQuality: 100, effort: 4 })
			.toBuffer();
	}
	const outline = STICKER_SHAPE_PATHS[shape];
	const photo = await sharp(source, { failOn: "error", limitInputPixels: 4e7 })
		.rotate()
		.resize(size, size, { fit: "cover", position: sharp.strategy.attention })
		.composite([
			{
				input: Buffer.from(
					`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><path d="${outline}" fill="#fff"/></svg>`,
				),
				blend: "dest-in",
			},
		])
		.png()
		.toBuffer();
	const backing = Buffer.from(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
			<defs><filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter></defs>
			<g transform="translate(${size / 2} ${size / 2}) scale(0.9) translate(${-size / 2} ${-size / 2})">
				<path d="${outline}" transform="translate(0 7)" fill="rgba(0,0,0,0.28)" stroke="rgba(0,0,0,0.28)" stroke-width="${OUTLINE}" stroke-linejoin="round" filter="url(#s)"/>
				<path d="${outline}" fill="#fff" stroke="#fff" stroke-width="${OUTLINE}" stroke-linejoin="round"/>
			</g>
		</svg>`,
	);
	const inner = await sharp(photo)
		.resize(Math.round(size * 0.9), Math.round(size * 0.9))
		.toBuffer();
	const offset = Math.round((size - size * 0.9) / 2);
	return sharp({
		create: {
			width: size,
			height: size,
			channels: 4,
			background: { r: 0, g: 0, b: 0, alpha: 0 },
		},
	})
		.composite([
			{ input: backing, top: 0, left: 0 },
			{ input: inner, top: offset, left: offset },
		])
		.webp({ quality: 88, alphaQuality: 90, effort: 4 })
		.toBuffer();
}

export async function writeSticker(bytes: Buffer) {
	requireMediaBackendInProduction();
	const filename = `${randomUUID()}.webp`;
	if (isCloudinaryConfigured()) {
		await uploadMediaToCloudinary(bytes, filename, "sticker");
	} else {
		const directory = stickerDirectory();
		await mkdir(directory, { recursive: true });
		await writeFile(path.join(directory, filename), bytes, {
			flag: "wx",
			mode: 0o600,
		});
	}
	return `${STICKER_URL_PREFIX}${filename}`;
}

export async function readSticker(filename: string) {
	if (isCloudinaryConfigured()) {
		const response = await fetchMediaFromCloudinary(
			filename,
			undefined,
			"sticker",
		);
		if (response.status === 404) return null;
		if (!response.ok)
			throw new Error(`Sticker storage returned ${response.status}`);
		return response.body;
	}
	return readFile(path.join(stickerDirectory(), filename)).catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code === "ENOENT") return null;
			throw error;
		},
	);
}

export async function deleteSticker(url: string) {
	const filename = stickerFilename(url);
	if (!filename) return;
	if (isCloudinaryConfigured()) {
		await deleteMediaFromCloudinary(filename, "sticker");
		return;
	}
	await unlink(path.join(stickerDirectory(), filename)).catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code !== "ENOENT")
				console.error("Could not remove sticker", error.code);
		},
	);
}
