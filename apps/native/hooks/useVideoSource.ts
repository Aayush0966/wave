import { isB2Media } from "@wave/db/schemas/direct-video";
import type { VideoSource } from "expo-video";
import { useEffect, useMemo, useState } from "react";
import { mediaSource, videoPlaybackUri } from "@/lib/chat-media";

export function useVideoSource(url: string, pending = false) {
	const direct = !pending && isB2Media(url);
	const [loaded, setLoaded] = useState<{
		url: string;
		source: VideoSource | null;
	}>();
	const immediate = useMemo(
		() => (pending ? url : direct ? null : mediaSource(url)),
		[direct, pending, url],
	);
	useEffect(() => {
		if (!direct) return;
		const controller = new AbortController();
		void videoPlaybackUri(url, controller.signal).then(
			(source) => {
				if (!controller.signal.aborted) setLoaded({ url, source });
			},
			() => {
				if (!controller.signal.aborted) setLoaded({ url, source: null });
			},
		);
		return () => controller.abort();
	}, [direct, url]);

	const current = loaded?.url === url ? loaded : undefined;
	return {
		source: direct ? current?.source : immediate,
		failed: direct && current?.source === null,
	};
}
