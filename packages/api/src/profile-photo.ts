import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
	deleteMediaFromCloudinary,
	fetchMediaFromCloudinary,
	isCloudinaryConfigured,
	mediaDirectory,
	requireMediaBackendInProduction,
	uploadMediaToCloudinary,
} from "./media-storage";

export const maxProfilePhotoBytes = 512 * 1024;
export const validProfilePhotoFilename = (filename: string) =>
	/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.jpg$/.test(filename);

const photoDirectory = () => path.join(mediaDirectory(), "avatars");
const photoPrefix = (userId: string) =>
	`/api/user/avatar/${encodeURIComponent(userId)}/`;
export const profilePhotoUrl = (userId: string, filename: string) =>
	`${photoPrefix(userId)}${filename}`;

export async function writeProfilePhoto(filename: string, bytes: Buffer) {
	requireMediaBackendInProduction();
	if (isCloudinaryConfigured()) {
		await uploadMediaToCloudinary(bytes, filename, "avatar");
		return;
	}
	const directory = photoDirectory();
	await mkdir(directory, { recursive: true });
	await writeFile(path.join(directory, filename), bytes, {
		flag: "wx",
		mode: 0o600,
	});
}

export async function readProfilePhoto(filename: string) {
	if (isCloudinaryConfigured()) {
		const response = await fetchMediaFromCloudinary(
			filename,
			undefined,
			"avatar",
		);
		if (response.status === 404) return null;
		if (!response.ok)
			throw new Error(`Photo storage returned ${response.status}`);
		return response.body;
	}
	return readFile(path.join(photoDirectory(), filename)).catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code === "ENOENT") return null;
			throw error;
		},
	);
}

export async function deleteProfilePhoto(userId: string, url: string | null) {
	const prefix = photoPrefix(userId);
	if (!url?.startsWith(prefix)) return;
	const filename = url.slice(prefix.length);
	if (!validProfilePhotoFilename(filename)) return;
	if (isCloudinaryConfigured()) {
		await deleteMediaFromCloudinary(filename, "avatar");
		return;
	}
	await unlink(path.join(photoDirectory(), filename)).catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code !== "ENOENT")
				console.error("Could not remove profile photo", error.code);
		},
	);
}
