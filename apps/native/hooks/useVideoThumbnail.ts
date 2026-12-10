import { createVideoPlayer, type VideoThumbnail } from "expo-video";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { videoPlaybackUri } from "@/lib/chat-media";

const thumbnails = new Map<string, VideoThumbnail>();
let queue = Promise.resolve();

export function useVideoThumbnail(url: string, local: boolean, enabled = true) {
	const [loaded, setLoaded] = useState<{
		url: string;
		image: VideoThumbnail;
	}>();
	useEffect(() => {
		if (!enabled || !url || Platform.OS === "web") return;
		const cached = thumbnails.get(url);
		if (cached) {
			setLoaded({ url, image: cached });
			return;
		}
		const controller = new AbortController();
		queue = queue
			.then(async () => {
				if (controller.signal.aborted) return;
				let image = thumbnails.get(url);
				if (!image) {
					const source = local
						? url
						: await videoPlaybackUri(url, controller.signal);
					if (controller.signal.aborted) return;
					const player = createVideoPlayer(null);
					try {
						await player.replaceAsync(source);
						const options = { maxWidth: 500, maxHeight: 500 };
						[image] = await player
							.generateThumbnailsAsync([0.5], options)
							.catch(() => []);
						if (!image)
							[image] = await player.generateThumbnailsAsync([0], options);
					} finally {
						player.release();
					}
					if (!image) return;
					thumbnails.set(url, image);
					const oldest = thumbnails.keys().next().value;
					if (thumbnails.size > 48 && oldest !== undefined)
						thumbnails.delete(oldest);
				}
				if (!controller.signal.aborted) setLoaded({ url, image });
			})
			.catch(() => {});
		return () => controller.abort();
	}, [enabled, local, url]);
	return (
		(loaded?.url === url ? loaded.image : undefined) ?? thumbnails.get(url)
	);
}
