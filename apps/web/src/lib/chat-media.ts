import { videoUploadPart } from "@wave/db/schemas/media.schemas";

export {
	MAX_MEDIA_BYTES,
	MEDIA_ACCEPT,
	MEDIA_TYPES,
	validateMedia,
	videoUploadPart,
} from "@wave/db/schemas/media.schemas";

export function matchesMediaSignature(bytes: Uint8Array, mime: string) {
	const ascii = (start: number, end: number) =>
		String.fromCharCode(...bytes.slice(start, end));
	switch (mime) {
		case "image/jpeg":
			return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
		case "image/png":
			return [137, 80, 78, 71, 13, 10, 26, 10].every(
				(value, i) => bytes[i] === value,
			);
		case "image/gif":
			return ["GIF87a", "GIF89a"].includes(ascii(0, 6));
		case "image/webp":
			return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
		case "video/mp4":
		case "audio/mp4":
			return ascii(4, 8) === "ftyp";
		case "audio/wav":
			return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE";
		case "video/quicktime":
			return ["ftyp", "moov", "mdat", "wide"].includes(ascii(4, 8));
		case "video/webm":
			return [0x1a, 0x45, 0xdf, 0xa3].every((value, i) => bytes[i] === value);
		default:
			return false;
	}
}

export async function sendChatMedia(form: FormData) {
	const endpoint = "/api/chat/media";
	const read = async (response: Response) => {
		if (response.ok) return response.json();
		const body = await response.json().catch(() => null);
		throw new Error(body?.error || "Upload failed. Please try again.");
	};
	const file = form.get("file");
	if (
		file instanceof File &&
		file.type.startsWith("video/") &&
		videoUploadPart(file.size, 0)
	) {
		form.delete("file");
		form.set("totalBytes", String(file.size));
		for (let index = 0; ; index++) {
			const part = videoUploadPart(file.size, index);
			if (!part) throw new Error("Couldn’t finish uploading the video.");
			form.set("partIndex", String(index));
			form.set(
				"file",
				file.slice(part.offset, part.offset + part.size, file.type),
				file.name,
			);
			const response = await fetch(endpoint, { method: "PUT", body: form });
			if (response.status !== 204) return read(response);
		}
	}
	return read(await fetch(endpoint, { method: "POST", body: form }));
}
