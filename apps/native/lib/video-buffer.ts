import type { VideoPlayer } from "expo-video";
import { Platform } from "react-native";

// Keep the lower threshold only until the first frame. A slow connection
// still gets the normal rebuffer margin after a stall.
export function startStreaming(player: VideoPlayer) {
	if (Platform.OS === "android")
		player.bufferOptions = { minBufferForPlayback: 0.35 };
}
export function afterFirstFrame(player: VideoPlayer) {
	if (Platform.OS === "android")
		player.bufferOptions = { minBufferForPlayback: 2 };
}
export function playLocalClip(player: VideoPlayer) {
	if (Platform.OS === "android")
		player.bufferOptions = { minBufferForPlayback: 0.05 };
	player.play();
}
