import Ionicons from "@expo/vector-icons/Ionicons";
import { MAX_MESSAGE_LENGTH } from "@wave/db/schemas/message.schemas";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Keyboard,
	KeyboardAvoidingView,
	PanResponder,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/Text";
import {
	fittedPhoto,
	type PhotoSticker,
	videoDurationLabel,
} from "@/lib/camera-capture";
import type { PickedMedia } from "@/lib/chat-media";

export type CapturedPreview = {
	media: PickedMedia;
	photoSize?: { width: number; height: number };
	hasAudio?: boolean;
};

const palette = [
	"❤️",
	"😂",
	"😍",
	"🔥",
	"✨",
	"🫶",
	"💋",
	"🎉",
	"🌸",
	"⭐",
	"🎂",
	"🐻",
	"😎",
	"👀",
	"💯",
	"🥹",
];
const stickerSize = 0.2;
const limitSticker = (value: number, edge: number) =>
	Math.min(1 - edge, Math.max(edge, value));
const textColor = "#FFFFFF";

function PhotoDecoration({
	sticker,
	width,
	height,
	selected,
	onSelect,
	onMove,
}: {
	sticker: PhotoSticker;
	width: number;
	height: number;
	selected: boolean;
	onSelect: () => void;
	onMove: (id: number, x: number, y: number) => void;
}) {
	const initial = useRef(sticker);
	const latest = useRef({ sticker, onMove, onSelect });
	latest.current = { sticker, onMove, onSelect };
	const fontSize = Math.min(width, height) * sticker.size;
	const pan = useMemo(
		() =>
			PanResponder.create({
				onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.hypot(dx, dy) > 4,
				onPanResponderGrant: () => {
					initial.current = latest.current.sticker;
					latest.current.onSelect();
				},
				onPanResponderMove: (_, { dx, dy }) => {
					const { id, x, y } = initial.current;
					latest.current.onMove(
						id,
						limitSticker(x + dx / width, fontSize / (2 * width)),
						limitSticker(y + dy / height, fontSize / (2 * height)),
					);
				},
			}),
		[fontSize, height, width],
	);
	const touchSize = fontSize * 1.25;
	return (
		<View
			{...pan.panHandlers}
			style={[
				styles.sticker,
				{
					left: sticker.x * width - touchSize / 2,
					top: sticker.y * height - touchSize / 2,
					width: touchSize,
					height: touchSize,
				},
				selected && styles.selectedSticker,
			]}
		>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Sticker ${sticker.emoji}`}
				accessibilityState={{ selected }}
				onPress={onSelect}
				style={styles.stickerButton}
			>
				<Text
					style={{ fontSize, lineHeight: fontSize * 1.2, textAlign: "center" }}
				>
					{sticker.emoji}
				</Text>
			</Pressable>
		</View>
	);
}

function ReviewVideo({
	media,
	muted,
	sending,
}: {
	media: PickedMedia;
	muted: boolean;
	sending: boolean;
}) {
	const player = useVideoPlayer(media.uri, (video) => {
		video.loop = true;
		video.timeUpdateEventInterval = 0.25;
		video.play();
	});
	const loaded = useEvent(player, "sourceLoad");
	const { status } = useEvent(player, "statusChange", {
		status: player.status,
	});
	const { isPlaying } = useEvent(player, "playingChange", {
		isPlaying: player.playing,
	});
	const progress = useEvent(player, "timeUpdate");
	const [seekWidth, setSeekWidth] = useState(0);
	useEffect(() => {
		player.muted = muted;
	}, [muted, player]);
	useEffect(() => {
		if (sending) player.pause();
	}, [player, sending]);
	const duration = loaded?.duration || (media.durationMs ?? 0) / 1000;
	const current = progress?.currentTime ?? 0;
	const played =
		duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0;
	const togglePlayback = () => {
		if (player.playing) player.pause();
		else player.play();
	};
	const playbackLabel = isPlaying ? "Pause video" : "Play video";
	return (
		<>
			<VideoView
				player={player}
				style={StyleSheet.absoluteFill}
				contentFit="contain"
				surfaceType="textureView"
				nativeControls={false}
				fullscreenOptions={{ enable: false }}
				accessibilityLabel="Recorded video"
			/>
			{status === "readyToPlay" && !isPlaying && !sending && (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Play video preview"
					onPress={togglePlayback}
					style={styles.centerPlay}
				>
					<Ionicons name="play" size={29} color={textColor} />
				</Pressable>
			)}
			{status === "loading" && <ActivityIndicator color={textColor} />}
			{status === "error" ? (
				<View pointerEvents="none" style={styles.previewError}>
					<Text variant="caption" style={styles.light}>
						Couldn’t play this preview.
					</Text>
				</View>
			) : (
				<View style={styles.playbackBar}>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={playbackLabel}
						onPress={togglePlayback}
						disabled={sending || status !== "readyToPlay"}
						style={styles.playbackButton}
					>
						<Ionicons
							name={isPlaying ? "pause" : "play"}
							size={18}
							color={textColor}
						/>
					</Pressable>
					<Pressable
						accessibilityRole="adjustable"
						accessibilityLabel="Video position"
						accessibilityValue={{
							min: 0,
							max: 100,
							now: Math.round(played * 100),
						}}
						accessibilityActions={[
							{ name: "increment" },
							{ name: "decrement" },
						]}
						onAccessibilityAction={({ nativeEvent }) => {
							if (duration <= 0) return;
							player.currentTime = Math.max(
								0,
								Math.min(
									duration,
									player.currentTime +
										(nativeEvent.actionName === "increment" ? 5 : -5),
								),
							);
						}}
						disabled={duration <= 0 || sending}
						onLayout={({ nativeEvent }) =>
							setSeekWidth(nativeEvent.layout.width)
						}
						onPress={({ nativeEvent }) => {
							if (seekWidth > 0)
								player.currentTime =
									duration *
									Math.max(0, Math.min(1, nativeEvent.locationX / seekWidth));
						}}
						style={styles.seekTarget}
					>
						<View pointerEvents="none" style={styles.seekTrack}>
							<View style={[styles.seekFill, { width: `${played * 100}%` }]} />
						</View>
					</Pressable>
					<Text variant="caption" style={[styles.light, styles.durationText]}>
						{videoDurationLabel(duration * 1000) ?? "0:00"}
					</Text>
				</View>
			)}
		</>
	);
}

export default function CameraReview({
	preview,
	stickersAvailable,
	muteAvailable,
	sending,
	error,
	onRetake,
	onSend,
}: {
	preview: CapturedPreview;
	stickersAvailable: boolean;
	muteAvailable: boolean;
	sending: boolean;
	error: string;
	onRetake: () => void;
	onSend: (caption: string, stickers: PhotoSticker[], muted: boolean) => void;
}) {
	const insets = useSafeAreaInsets();
	const [caption, setCaption] = useState("");
	const [stickers, setStickers] = useState<PhotoSticker[]>([]);
	const [selected, setSelected] = useState<number | null>(null);
	const [picker, setPicker] = useState(false);
	const [muted, setMuted] = useState(false);
	const [bounds, setBounds] = useState({ width: 0, height: 0 });
	const id = useRef(0);
	const photo = preview.media.kind === "image";
	const frame = preview.photoSize
		? fittedPhoto(bounds, preview.photoSize)
		: bounds;
	const moveSticker = (stickerId: number, x: number, y: number) =>
		setStickers((current) =>
			current.map((sticker) =>
				sticker.id === stickerId ? { ...sticker, x, y } : sticker,
			),
		);
	const addSticker = (emoji: string) => {
		if (stickers.length >= 8) return;
		const next = ++id.current;
		const offset = ((stickers.length % 3) - 1) * 0.12;
		setStickers([
			...stickers,
			{ id: next, emoji, x: 0.5 + offset, y: 0.5 - offset, size: stickerSize },
		]);
		setSelected(next);
		setPicker(false);
	};
	return (
		<KeyboardAvoidingView
			// Android needs "height": this screen lives in a full-screen Modal,
			// which does not resize when the keyboard opens, so with no behavior
			// the keyboard covered the caption input.
			behavior={Platform.OS === "ios" ? "padding" : "height"}
			style={[
				styles.screen,
				{
					paddingTop: insets.top + 6,
					paddingBottom: Math.max(12, insets.bottom + 4),
					paddingLeft: Math.max(12, insets.left),
					paddingRight: Math.max(12, insets.right),
				},
			]}
		>
			<View style={styles.header}>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Retake"
					disabled={sending}
					onPress={onRetake}
					style={styles.tool}
				>
					<Ionicons name="arrow-back" size={22} color={textColor} />
				</Pressable>
				<Text variant="heading" style={styles.light}>
					{photo ? "Review photo" : "Review video"}
				</Text>
				{photo && stickersAvailable ? (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Stickers"
						accessibilityState={{ expanded: picker }}
						disabled={sending}
						onPress={() => {
							Keyboard.dismiss();
							setPicker(!picker);
						}}
						style={[styles.tool, picker && styles.toolSelected]}
					>
						<Ionicons
							name="happy-outline"
							size={22}
							color={picker ? "#0D1C17" : textColor}
						/>
					</Pressable>
				) : !photo && preview.hasAudio && muteAvailable ? (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={muted ? "Restore sound" : "Mute video"}
						accessibilityState={{ selected: muted }}
						disabled={sending}
						onPress={() => setMuted(!muted)}
						style={[styles.tool, muted && styles.toolSelected]}
					>
						<Ionicons
							name={muted ? "volume-mute-outline" : "volume-high-outline"}
							size={22}
							color={muted ? "#0D1C17" : textColor}
						/>
					</Pressable>
				) : (
					<View style={styles.toolPlaceholder} />
				)}
			</View>
			<View
				style={styles.stage}
				onLayout={({ nativeEvent }) => setBounds(nativeEvent.layout)}
			>
				{photo ? (
					<View
						style={[styles.photo, frame]}
						pointerEvents={sending ? "none" : "auto"}
					>
						<Image
							source={preview.media.uri}
							contentFit="contain"
							style={StyleSheet.absoluteFill}
							accessibilityLabel="Captured photo"
						/>
						{stickers.map((sticker) => (
							<PhotoDecoration
								key={sticker.id}
								sticker={sticker}
								width={frame.width}
								height={frame.height}
								selected={sticker.id === selected}
								onSelect={() => setSelected(sticker.id)}
								onMove={moveSticker}
							/>
						))}
					</View>
				) : (
					<ReviewVideo media={preview.media} muted={muted} sending={sending} />
				)}
			</View>
			<View style={styles.footer}>
				{picker && (
					<ScrollView
						horizontal
						style={styles.paletteScroll}
						keyboardShouldPersistTaps="handled"
						contentContainerStyle={styles.palette}
						showsHorizontalScrollIndicator={false}
					>
						{palette.map((emoji) => (
							<Pressable
								key={emoji}
								accessibilityRole="button"
								accessibilityLabel={`Add ${emoji} sticker`}
								disabled={stickers.length >= 8}
								onPress={() => addSticker(emoji)}
								style={styles.choice}
							>
								<Text style={styles.emoji}>{emoji}</Text>
							</Pressable>
						))}
					</ScrollView>
				)}
				{selected !== null && (
					<View style={styles.stickerTools}>
						<Text variant="caption" style={styles.secondary}>
							Drag to move sticker
						</Text>
						<Pressable
							accessibilityRole="button"
							disabled={sending}
							onPress={() => {
								setStickers(
									stickers.filter((sticker) => sticker.id !== selected),
								);
								setSelected(null);
							}}
						>
							<Text variant="label" style={styles.light}>
								Remove sticker
							</Text>
						</Pressable>
					</View>
				)}
				{!!error && (
					<Text
						variant="caption"
						accessibilityLiveRegion="polite"
						style={styles.error}
					>
						{error}
					</Text>
				)}
				<View style={styles.sendRow}>
					<TextInput
						accessibilityLabel="Caption"
						placeholder="Add a caption…"
						placeholderTextColor="#A7ACB8"
						value={caption}
						onChangeText={setCaption}
						onFocus={() => setPicker(false)}
						editable={!sending}
						maxLength={MAX_MESSAGE_LENGTH}
						multiline
						style={styles.caption}
					/>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Send"
						accessibilityState={{ busy: sending }}
						disabled={sending}
						onPress={() => {
							Keyboard.dismiss();
							onSend(caption.trim(), stickers, muted);
						}}
						android_ripple={{ color: "#10231D26" }}
						style={[styles.send, sending && styles.pressed]}
					>
						{sending ? (
							<ActivityIndicator color="#10231D" />
						) : (
							<>
								<Text variant="label" style={styles.sendText}>
									Send
								</Text>
								<Ionicons name="send" size={16} color="#10231D" />
							</>
						)}
					</Pressable>
				</View>
			</View>
		</KeyboardAvoidingView>
	);
}

const styles = StyleSheet.create({
	screen: { ...StyleSheet.absoluteFill, backgroundColor: "#0C0E12", gap: 10 },
	header: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		flexShrink: 0,
	},
	tool: {
		width: 44,
		height: 44,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: 22,
		backgroundColor: "#1C2028",
		borderWidth: 1,
		borderColor: "#333944",
	},
	toolSelected: { backgroundColor: "#A4EACA", borderColor: "#A4EACA" },
	toolPlaceholder: { width: 44, height: 44 },
	stage: {
		flexBasis: 0,
		flexGrow: 1,
		flexShrink: 1,
		minHeight: 0,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: 20,
		overflow: "hidden",
		backgroundColor: "#050609",
	},
	photo: { position: "relative", overflow: "hidden" },
	sticker: {
		position: "absolute",
		borderColor: "transparent",
		borderWidth: 1,
		borderRadius: 12,
	},
	selectedSticker: { borderColor: "#FFFFFFA0", borderStyle: "dashed" },
	stickerButton: { flex: 1, alignItems: "center", justifyContent: "center" },
	centerPlay: {
		width: 62,
		height: 62,
		borderRadius: 31,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: "#141820E6",
		borderWidth: 1,
		borderColor: "#FFFFFF35",
	},
	playbackBar: {
		position: "absolute",
		left: 10,
		right: 10,
		bottom: 10,
		flexDirection: "row",
		alignItems: "center",
		gap: 9,
		paddingHorizontal: 8,
		paddingRight: 14,
		borderRadius: 19,
		backgroundColor: "#141820EA",
	},
	playbackButton: {
		width: 38,
		height: 40,
		alignItems: "center",
		justifyContent: "center",
	},
	seekTarget: { flex: 1, height: 40, justifyContent: "center" },
	seekTrack: {
		height: 3,
		borderRadius: 2,
		backgroundColor: "#FFFFFF4D",
		overflow: "hidden",
	},
	seekFill: { height: 3, borderRadius: 2, backgroundColor: "#A4EACA" },
	durationText: { fontVariant: ["tabular-nums"] },

	previewError: { backgroundColor: "#101319ED", borderRadius: 10, padding: 8 },
	footer: { flexShrink: 0, gap: 8, paddingTop: 1 },
	paletteScroll: { flexGrow: 0, height: 52 },
	palette: { gap: 8, paddingVertical: 2 },
	choice: {
		width: 48,
		height: 48,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: 14,
		backgroundColor: "#1C2028",
	},
	emoji: { fontSize: 26, lineHeight: 31 },
	stickerTools: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		paddingHorizontal: 4,
	},
	sendRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
	caption: {
		flex: 1,
		minHeight: 48,
		maxHeight: 94,
		paddingHorizontal: 14,
		paddingVertical: 10,
		borderRadius: 20,
		backgroundColor: "#1C2028",
		borderWidth: 1,
		borderColor: "#343B48",
		color: textColor,
		fontSize: 15,
	},
	send: {
		minWidth: 92,
		minHeight: 48,
		paddingHorizontal: 12,
		borderRadius: 23,
		backgroundColor: "#A4EACA",
		overflow: "hidden",
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 7,
	},
	pressed: { opacity: 0.8 },
	light: { color: textColor },
	secondary: { color: "#B4BBC9" },
	error: { color: "#FF99A7" },
	sendText: { color: "#10231D" },
});
