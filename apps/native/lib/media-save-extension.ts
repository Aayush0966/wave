/** The upload name may be opaque (e.g. a catalog GIF). Inspect the downloaded
 * file, never a default extension, so the gallery imports the original format. */
export function imageSaveExtension(header: Uint8Array) {
	if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff)
		return "jpg";
	if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => header[i] === byte))
		return "png";
	const signature = String.fromCharCode(...header.subarray(0, 12));
	if (signature.startsWith("GIF87a") || signature.startsWith("GIF89a"))
		return "gif";
	if (signature.startsWith("RIFF") && signature.slice(8) === "WEBP")
		return "webp";
	return null;
}

export function videoSaveExtension(url: string) {
	const path = url.split(/[?#]/, 1)[0] ?? "";
	return /\.(mp4|mov|webm)$/i.exec(path)?.[1]?.toLowerCase() ?? "mp4";
}
