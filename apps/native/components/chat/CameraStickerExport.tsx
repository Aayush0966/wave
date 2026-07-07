import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import type { PhotoSticker } from "@/lib/camera-capture";
import { deleteCapture } from "@/lib/camera-editing";

const DomWebView = lazy(async () => ({
	default: (await import("@expo/dom-webview")).DomWebView,
}));

export type CameraStickerJob = {
	uri: string;
	stickers: Omit<PhotoSticker, "id">[];
	resolve: (uri: string) => void;
	reject: (error: Error) => void;
};

function localPhotoScript(uri: string, stickers: CameraStickerJob["stickers"]) {
	const data = JSON.stringify({ uri, stickers }).replaceAll("<", "\\u003c");
	return `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; script-src 'unsafe-inline'">
<script>
const { uri, stickers } = ${data};
const image = new Image();
image.onerror = () => window.ReactNativeWebView.postMessage("");
image.onload = () => {
	try {
		const scale = Math.min(1, 2560 / Math.max(image.naturalWidth, image.naturalHeight));
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(image.naturalWidth * scale);
		canvas.height = Math.round(image.naturalHeight * scale);
		const ctx = canvas.getContext("2d", { alpha: false });
		ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		for (const sticker of stickers) {
			ctx.font = (sticker.size * Math.min(canvas.width, canvas.height)) + "px sans-serif";
			ctx.fillText(sticker.emoji, sticker.x * canvas.width, sticker.y * canvas.height);
		}
		window.ReactNativeWebView.postMessage(canvas.toDataURL("image/jpeg", 0.92).split(",")[1]);
	} catch (_) { window.ReactNativeWebView.postMessage(""); }
};
image.src = uri;
</script>`;
}

/** Local canvas fallback for builds with the WebView and no native sticker renderer. */
export default function CameraStickerExport({
	job,
}: {
	job: CameraStickerJob;
}) {
	const [source, setSource] = useState<string>();
	const finished = useRef(false);
	useEffect(() => {
		let html: File | undefined;
		try {
			if (!job.uri.startsWith("file:"))
				throw new Error("Expected a local photo.");
			html = new File(Paths.cache, `wave-stickers-${Crypto.randomUUID()}.html`);
			html.create();
			html.write(localPhotoScript(job.uri, job.stickers));
			setSource(html.uri);
		} catch {
			job.reject(new Error("Couldn’t open this photo for editing."));
		}
		return () => {
			if (html) deleteCapture(html.uri);
		};
	}, [job]);

	const finish = (encoded: string) => {
		if (finished.current) return;
		finished.current = true;
		let output: File | undefined;
		try {
			if (!encoded) throw new Error("The preview didn’t export.");
			output = new File(
				Paths.cache,
				`wave-stickers-${Crypto.randomUUID()}.jpg`,
			);
			output.create();
			output.write(encoded, { encoding: "base64" });
			job.resolve(output.uri);
		} catch {
			if (output) deleteCapture(output.uri);
			job.reject(new Error("Couldn’t apply the stickers. Try again."));
		}
	};
	return source ? (
		<View
			pointerEvents="none"
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
		>
			<Suspense fallback={null}>
				<DomWebView
					source={{ uri: source }}
					useExpoModulesBridge={false}
					onMessage={({ nativeEvent }) => finish(nativeEvent.data)}
					onRenderProcessGone={() => finish("")}
					onContentProcessDidTerminate={() => finish("")}
				/>
			</Suspense>
		</View>
	) : null;
}
