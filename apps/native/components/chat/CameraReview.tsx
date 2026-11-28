import Ionicons from "@expo/vector-icons/Ionicons";
import { MAX_MESSAGE_LENGTH } from "@wave/db/schemas/message.schemas";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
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
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/Text";
import {
	type ClipRange,
	fittedPhoto,
	type PhotoSticker,
	scaleSticker,
	trimAt,
	videoDurationLabel,
} from "@/lib/camera-capture";
import { cameraEditor } from "@/lib/camera-editing";
import type { PickedMedia } from "@/lib/chat-media";
import { trpc } from "@/lib/trpc-client";
import { playLocalClip } from "@/lib/video-buffer";
import StickerImage from "./StickerImage";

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
	"🤣",
	"😭",
	"🤭",
	"🥰",
	"🥳",
	"🤩",
	"🤪",
	"😇",
	"🤫",
	"🫠",
	"🤯",
	"🤔",
	"🥱",
	"😴",
	"🤡",
	"👻",
	"👽",
	"💀",
	"🫡",
	"🙈",
	"🫣",
	"😮‍💨",
	"💖",
	"💔",
	"🩵",
	"🖤",
	"🤍",
	"💌",
	"🫰",
	"🤝",
	"🙏",
	"🤞",
	"💪",
	"👌",
	"👏",
	"✌️",
	"🫵",
	"👉",
	"👇",
	"💫",
	"🌟",
	"⚡",
	"🌈",
	"☀️",
	"🌙",
	"☁️",
	"❄️",
	"🪐",
	"🌻",
	"🌹",
	"🍀",
	"🦋",
	"🐶",
	"🐱",
	"🐼",
	"🐥",
	"🐸",
	"🍒",
	"🍕",
	"☕",
	"🧋",
	"🍿",
	"🏆",
	"⚽",
	"🎧",
	"🎵",
	"🎯",
	"🚀",
	"👑",
	"🕶️",
	"🎀",
	"📍",
	"🇳🇵",
];
const toolFade = FadeIn.duration(140).reduceMotion(ReduceMotion.System);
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
	const touchSize = Math.max(38, fontSize * 1.25);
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
				accessibilityLabel={
					sticker.imageUri ? "My sticker" : `Sticker ${sticker.emoji}`
				}
				accessibilityState={{ selected }}
				onPress={onSelect}
				style={styles.stickerButton}
			>
				{sticker.imageUri ? (
					<StickerImage url={sticker.imageUri} size={fontSize} />
				) : (
					<Text
						allowFontScaling={false}
						style={{
							fontSize,
							lineHeight: fontSize * 1.2,
							textAlign: "center",
							includeFontPadding: false,
						}}
					>
						{sticker.emoji}
					</Text>
				)}
			</Pressable>
		</View>
	);
}

function ReviewVideo({
	media,
	muted,
	sending,
	range,
	onTrim,
	children,
	onBounds,
	clean,
}: {
	media: PickedMedia;
	muted: boolean;
	sending: boolean;
	range: ClipRange;
	onTrim: (range: ClipRange) => void;
	children: ReactNode;
	onBounds: (size: { width: number; height: number }) => void;
	clean: boolean;
}) {
	const player = useVideoPlayer(media.uri, (video) => {
		video.timeUpdateEventInterval = 0.1;
		playLocalClip(video);
	});
	const loaded = useEvent(player, "sourceLoad");
	const { status } = useEvent(player, "statusChange", {
		status: player.status,
	});
	const { isPlaying } = useEvent(player, "playingChange", {
		isPlaying: player.playing,
	});
	const progress = useEvent(player, "timeUpdate");
	const [width, setWidth] = useState(0);
	const duration = Math.round(
		(loaded?.duration || player.duration || (media.durationMs ?? 0) / 1000) *
			1000,
	);
	const end = range.endMs || duration;
	const current = Math.max(
		0,
		Math.min(duration, Math.round((progress?.currentTime ?? 0) * 1000)),
	);
	const mark = (ms: number) =>
		`${videoDurationLabel(ms) ?? "0:00"}.${Math.floor((ms % 1000) / 100)}`;
	useEffect(() => {
		if (clean && !sending) {
			player.currentTime = range.startMs / 1000;
			player.play();
		}
	}, [clean, player, range.startMs, sending]);
	const seek = (ms: number) => {
		player.pause();
		player.currentTime = clean
			? Math.max(range.startMs, Math.min(ms, end - 1)) / 1000
			: Math.max(0, Math.min(ms, duration)) / 1000;
	};
	useEffect(() => {
		player.muted = muted;
	}, [player, muted]);
	useEffect(() => {
		if (sending) player.pause();
	}, [player, sending]);
	useEffect(() => {
		player.loop = !range.endMs;
	}, [player, range.endMs]);
	useEffect(() => {
		if (range.endMs && !sending && isPlaying && current >= range.endMs) {
			player.currentTime = range.startMs / 1000;
			player.play();
		}
	}, [player, current, range, isPlaying, sending]);
	useEffect(() => {
		const subscription = player.addListener("playToEnd", () => {
			if (range.endMs && !sending) {
				player.currentTime = range.startMs / 1000;
				player.play();
			}
		});
		return () => subscription.remove();
	}, [player, range, sending]);
	const toggle = () => {
		if (player.playing) player.pause();
		else {
			if (current < range.startMs || current >= end)
				player.currentTime = range.startMs / 1000;
			player.play();
		}
	};
	return (
		<>
			<View
				style={styles.stage}
				onLayout={({ nativeEvent }) => onBounds(nativeEvent.layout)}
			>
				<VideoView
					player={player}
					style={StyleSheet.absoluteFill}
					contentFit="contain"
					surfaceType="textureView"
					nativeControls={false}
					fullscreenOptions={{ enable: false }}
					accessibilityLabel="Recorded video"
				/>
				{children}
				{status === "loading" && <ActivityIndicator color="white" />}
				{status === "error" && (
					<Text style={styles.error}>Couldn’t play this video.</Text>
				)}
			</View>
			<View style={styles.playbackBar}>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={isPlaying ? "Pause video" : "Play video"}
					onPress={toggle}
					disabled={sending || status !== "readyToPlay"}
					style={styles.playbackButton}
				>
					<Ionicons
						name={isPlaying ? "pause" : "play"}
						size={18}
						color="white"
					/>
				</Pressable>
				<Text variant="caption" style={[styles.light, styles.durationText]}>
					{mark(current)}
				</Text>
				<Pressable
					accessibilityRole="adjustable"
					accessibilityLabel="Video position"
					accessibilityValue={{
						min: 0,
						max: duration,
						now: current,
						text: mark(current),
					}}
					accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
					onAccessibilityAction={({ nativeEvent }) =>
						seek(
							current + (nativeEvent.actionName === "increment" ? 100 : -100),
						)
					}
					onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
					onPress={({ nativeEvent }) => {
						if (width) seek((duration * nativeEvent.locationX) / width);
					}}
					disabled={!duration || sending}
					style={styles.seekTarget}
				>
					<View pointerEvents="none" style={styles.seekTrack}>
						{!!duration && (
							<View
								style={[
									styles.seekFill,
									{
										left: `${(100 * range.startMs) / duration}%`,
										width: `${(100 * (end - range.startMs)) / duration}%`,
									},
								]}
							/>
						)}
					</View>
					{!!duration && (
						<View
							pointerEvents="none"
							style={{
								position: "absolute",
								height: 18,
								width: 4,
								borderRadius: 2,
								backgroundColor: "white",
								left: `${(current * 100) / duration}%`,
							}}
						/>
					)}
				</Pressable>
				<Text variant="caption" style={[styles.light, styles.durationText]}>
					{mark(duration)}
				</Text>
			</View>
			{!!cameraEditor?.editVideo && !clean && duration > 500 && (
				<View style={styles.stickerTools}>
					{(["start", "end"] as const).map((edge) => (
						<Pressable
							key={edge}
							accessibilityRole="button"
							disabled={sending}
							style={styles.trimButton}
							onPress={() => {
								const next = trimAt(
									range,
									edge,
									player.currentTime * 1000,
									duration,
								);
								onTrim(next);
								seek(next.startMs);
							}}
						>
							<Text variant="caption" style={styles.light}>
								{edge === "start" ? "Set start" : "Set end"} ·{" "}
								{mark(edge === "start" ? range.startMs : end)}
							</Text>
						</Pressable>
					))}
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Reset trim"
						style={styles.tool}
						disabled={sending}
						onPress={() => {
							onTrim({ startMs: 0, endMs: 0 });
							seek(0);
						}}
					>
						<Ionicons name="refresh" size={18} color="white" />
					</Pressable>
				</View>
			)}
		</>
	);
}

export default function CameraReview({
	preview,
	draft = false,
	stickersAvailable,
	muteAvailable,
	sending,
	error,
	onRetake,
	onSend,
}: {
	preview: CapturedPreview;
	draft?: boolean;
	stickersAvailable: boolean;
	muteAvailable: boolean;
	sending: boolean;
	error: string;
	onRetake: () => void;
	onSend: (
		caption: string,
		stickers: PhotoSticker[],
		muted: boolean,
		range: ClipRange,
	) => void;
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
	const [videoSize, setVideoSize] = useState<{
		width: number;
		height: number;
	}>();
	const [range, setRange] = useState<ClipRange>({ startMs: 0, endMs: 0 });
	const [clean, setClean] = useState(false);
	const [frameError, setFrameError] = useState(false);
	const [photoSize, setPhotoSize] = useState(preview.photoSize);
	const sourceSize = photoSize ?? videoSize;
	const frame = sourceSize ? fittedPhoto(bounds, sourceSize) : bounds;
	const allowStickers = photo
		? stickersAvailable && !!photoSize
		: !!cameraEditor?.editVideo && !!videoSize;
	const library = trpc.sticker.list.useQuery(undefined, {
		enabled: picker && !!cameraEditor?.editVideo,
		staleTime: 60_000,
		meta: { showErrorToast: false },
	});
	useEffect(() => {
		if (photo || !cameraEditor?.videoFrame) return;
		let active = true;
		void cameraEditor
			.videoFrame(preview.media.uri)
			.then((size) => {
				if (active) setVideoSize(size);
			})
			.catch(() => {
				if (active) setFrameError(true);
			});
		return () => {
			active = false;
		};
	}, [photo, preview.media.uri]);
	const resize = (delta: number) =>
		setStickers((current) =>
			current.map((sticker) =>
				sticker.id === selected
					? scaleSticker(sticker, sticker.size + delta, frame)
					: sticker,
			),
		);
	const moveSticker = (stickerId: number, x: number, y: number) =>
		setStickers((current) =>
			current.map((sticker) =>
				sticker.id === stickerId ? { ...sticker, x, y } : sticker,
			),
		);
	const addSticker = (emoji: string, imageUri?: string) => {
		if (stickers.length >= 8) return;
		const next = ++id.current;
		const offset = ((stickers.length % 3) - 1) * 0.12;
		setStickers([
			...stickers,
			{
				id: next,
				emoji,
				imageUri,
				x: 0.5 + offset,
				y: 0.5 - offset,
				size: stickerSize,
			},
		]);
		setSelected(next);
		setPicker(false);
	};
	const stickerButton = (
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
	);
	const selectionTools = (
		<Animated.View
			entering={toolFade}
			style={photo ? styles.photoTools : styles.stickerTools}
		>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Shrink sticker"
				disabled={sending}
				onPress={() => resize(-0.06)}
				style={styles.tool}
			>
				<Ionicons name="remove" size={22} color="white" />
			</Pressable>
			{!photo && (
				<Text variant="caption" style={styles.secondary}>
					Drag to move
				</Text>
			)}
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Enlarge sticker"
				disabled={sending}
				onPress={() => resize(0.06)}
				style={styles.tool}
			>
				<Ionicons name="add" size={22} color="white" />
			</Pressable>
			<Pressable
				accessibilityRole="button"
				disabled={sending}
				accessibilityLabel="Remove sticker"
				onPress={() => {
					setStickers(stickers.filter((sticker) => sticker.id !== selected));
					setSelected(null);
				}}
			>
				<View style={styles.tool}>
					<Ionicons name="trash-outline" color="white" size={20} />
				</View>
			</Pressable>
		</Animated.View>
	);
	const stickerPicker = picker ? (
		<ScrollView
			horizontal
			style={styles.paletteScroll}
			keyboardShouldPersistTaps="handled"
			contentContainerStyle={styles.palette}
			showsHorizontalScrollIndicator={false}
		>
			{!!cameraEditor?.editVideo && library.isLoading && (
				<ActivityIndicator color="white" />
			)}
			{!!cameraEditor?.editVideo && library.isError && (
				<Pressable
					onPress={() => void library.refetch()}
					style={styles.trimButton}
				>
					<Text variant="caption" style={styles.light}>
						Retry my stickers
					</Text>
				</Pressable>
			)}
			{!!cameraEditor?.editVideo &&
				library.data?.map((item) => (
					<Pressable
						key={item.id}
						accessibilityRole="button"
						accessibilityLabel="Add saved sticker"
						disabled={sending || stickers.length >= 8}
						onPress={() => addSticker("", item.imageUrl)}
						style={styles.choice}
					>
						<StickerImage url={item.imageUrl} size={42} />
					</Pressable>
				))}
			{palette.map((emoji) => (
				<Pressable
					key={emoji}
					accessibilityRole="button"
					accessibilityLabel={`Add ${emoji} sticker`}
					disabled={sending || stickers.length >= 8}
					onPress={() => addSticker(emoji)}
					style={styles.choice}
				>
					<Text style={styles.emoji}>{emoji}</Text>
				</Pressable>
			))}
		</ScrollView>
	) : null;
	const layers = (
		<View
			style={[styles.photo, { width: frame.width, height: frame.height }]}
			pointerEvents={sending || clean ? "none" : "box-none"}
		>
			{stickers.map((sticker) => (
				<PhotoDecoration
					key={sticker.id}
					sticker={sticker}
					width={frame.width}
					height={frame.height}
					selected={!clean && sticker.id === selected}
					onSelect={() => setSelected(sticker.id)}
					onMove={moveSticker}
				/>
			))}
		</View>
	);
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
					accessibilityLabel={draft ? "Cancel edits" : "Retake"}
					disabled={sending}
					onPress={onRetake}
					style={styles.tool}
				>
					<Ionicons name="arrow-back" size={22} color={textColor} />
				</Pressable>
				{!photo && (
					<Pressable
						accessibilityRole="button"
						onPress={() => {
							Keyboard.dismiss();
							setPicker(false);
							setSelected(null);
							setClean(!clean);
						}}
						disabled={sending}
						style={styles.trimButton}
					>
						<Text variant="label" style={styles.light}>
							{clean ? "Edit" : "Preview"}
						</Text>
					</Pressable>
				)}
				{!photo && !clean && allowStickers && stickerButton}
				{!clean && !photo && preview.hasAudio && muteAvailable && (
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
				)}
			</View>
			{photo ? (
				<View
					style={styles.stage}
					onLayout={({ nativeEvent }) => setBounds(nativeEvent.layout)}
				>
					<Image
						source={preview.media.uri}
						contentFit="contain"
						style={StyleSheet.absoluteFill}
						accessibilityLabel="Captured photo"
						onLoad={({ source }) =>
							setPhotoSize({ width: source.width, height: source.height })
						}
					/>
					<Pressable
						accessible={false}
						style={StyleSheet.absoluteFill}
						onPress={() => {
							Keyboard.dismiss();
							setPicker(false);
							setSelected(null);
						}}
					/>
					{layers}
					<View pointerEvents="box-none" style={styles.photoRail}>
						{allowStickers && stickerButton}
						{selected !== null && selectionTools}
					</View>
					{picker && (
						<Animated.View entering={toolFade} style={styles.photoPalette}>
							{stickerPicker}
						</Animated.View>
					)}
				</View>
			) : (
				<ReviewVideo
					media={preview.media}
					muted={muted}
					sending={sending}
					range={range}
					onTrim={setRange}
					onBounds={setBounds}
					clean={clean}
				>
					{layers}
				</ReviewVideo>
			)}
			{frameError && (
				<Text variant="caption" style={styles.secondary}>
					Stickers are unavailable for this video.
				</Text>
			)}
			<View style={styles.footer}>
				{!photo && picker && stickerPicker}
				{!photo && selected !== null && selectionTools}
				{!!error && (
					<Text
						variant="caption"
						accessibilityLiveRegion="polite"
						style={styles.error}
					>
						{error}
					</Text>
				)}
				<View style={[styles.sendRow, draft && { justifyContent: "flex-end" }]}>
					{!draft && (
						<TextInput
							accessibilityLabel="Caption"
							placeholder="Add a caption…"
							placeholderTextColor="#A7ACB8"
							value={caption}
							onChangeText={setCaption}
							onFocus={() => {
								setPicker(false);
								setSelected(null);
							}}
							editable={!sending}
							maxLength={MAX_MESSAGE_LENGTH}
							multiline
							style={styles.caption}
						/>
					)}
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={draft ? "Apply edits" : "Send"}
						accessibilityState={{ busy: sending }}
						disabled={sending}
						onPress={() => {
							Keyboard.dismiss();
							onSend(caption.trim(), stickers, muted, range);
						}}
						android_ripple={{ color: "#10231D26" }}
						style={[styles.send, sending && styles.pressed]}
					>
						{sending ? (
							<ActivityIndicator color="#10231D" />
						) : (
							<>
								<Text variant="label" style={styles.sendText}>
									{draft ? "Apply edits" : "Send"}
								</Text>
								<Ionicons
									name={draft ? "checkmark" : "send"}
									size={16}
									color="#10231D"
								/>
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
	trimButton: {
		paddingHorizontal: 10,
		minHeight: 44,
		justifyContent: "center",
		borderRadius: 18,
		backgroundColor: "#1C2028",
	},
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
	photoRail: {
		position: "absolute",
		top: 10,
		right: 10,
		alignItems: "center",
		gap: 6,
	},
	photoTools: { gap: 6 },
	photoPalette: { position: "absolute", bottom: 8, left: 8, right: 8 },
	photo: { position: "relative", overflow: "hidden" },
	sticker: {
		position: "absolute",
		borderColor: "transparent",
		borderWidth: 1,
		borderRadius: 12,
	},
	selectedSticker: { borderColor: "#FFFFFFA0", borderStyle: "dashed" },
	stickerButton: { flex: 1, alignItems: "center", justifyContent: "center" },
	playbackBar: {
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
		height: 6,
		borderRadius: 3,
		backgroundColor: "#FFFFFF4D",
		overflow: "hidden",
	},
	seekFill: { height: 6, borderRadius: 2, backgroundColor: "#A4EACA" },
	durationText: { fontVariant: ["tabular-nums"] },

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
