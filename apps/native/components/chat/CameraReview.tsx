import Ionicons from "@expo/vector-icons/Ionicons";
import { MAX_MESSAGE_LENGTH } from "@wave/db/schemas/message.schemas";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import {
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	ActivityIndicator,
	Keyboard,
	KeyboardAvoidingView,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	TextInput,
	View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	FadeIn,
	measure,
	ReduceMotion,
	runOnJS,
	type SharedValue,
	useAnimatedRef,
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/Text";
import {
	type ClipRange,
	clipZoom,
	fittedPhoto,
	type PhotoSticker,
	pinchHit,
	scaleSticker,
	stickerTouchSize,
} from "@/lib/camera-capture";
import { cameraEditor } from "@/lib/camera-editing";
import type { PickedMedia } from "@/lib/chat-media";
import { trpc } from "@/lib/trpc-client";
import { playLocalClip } from "@/lib/video-buffer";
import { ClipTrim, mark } from "./ClipTrim";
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
const textColor = "#FFFFFF";

function PhotoDecoration({
	sticker,
	width,
	height,
	selected,
	onSelect,
	onChange,
	pinchPreview,
	pinch,
}: {
	sticker: PhotoSticker;
	width: number;
	height: number;
	selected: boolean;
	onSelect: () => void;
	onChange: (next: PhotoSticker) => void;
	pinchPreview: SharedValue<PhotoSticker | null>;
	pinch: ReturnType<typeof Gesture.Pinch>;
}) {
	const fontSize = Math.min(width, height) * sticker.size;
	const drag = useSharedValue<PhotoSticker | null>(null);
	// Keep the last transform until React has committed the exported position.
	useLayoutEffect(() => {
		if (drag.value?.x === sticker.x && drag.value.y === sticker.y)
			drag.value = null;
	}, [sticker, drag]);
	const joinedPinch = useSharedValue(false);
	const pan = Gesture.Pan()
		.simultaneousWithExternalGesture(pinch)
		.onBegin(() => {
			joinedPinch.value = false;
		})
		.onTouchesDown((e) => {
			if (e.numberOfTouches > 1) {
				joinedPinch.value = true;
				drag.value = null;
			}
		})
		.maxPointers(1)
		.minDistance(3)
		.onStart(() => {
			runOnJS(onSelect)();
		})
		.onUpdate((e) => {
			if (joinedPinch.value || e.numberOfPointers !== 1) return;
			drag.value = scaleSticker(
				{
					...sticker,
					x: sticker.x + e.translationX / Math.max(1, width),
					y: sticker.y + e.translationY / Math.max(1, height),
				},
				sticker.size,
				{ width, height },
			);
		})
		.onFinalize((_, success) => {
			if (success && drag.value) runOnJS(onChange)(drag.value);
			else drag.value = null;
		});
	const animated = useAnimatedStyle(() => {
		const next =
			(pinchPreview.value?.id === sticker.id ? pinchPreview.value : null) ??
			drag.value ??
			sticker;
		return {
			transform: [
				{ translateX: (next.x - sticker.x) * width },
				{ translateY: (next.y - sticker.y) * height },
				{ scale: next.size / sticker.size },
			],
		};
	});
	const touchSize = stickerTouchSize(sticker.size, width, height);
	return (
		<GestureDetector gesture={pan}>
			<Animated.View
				style={[
					styles.sticker,
					animated,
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
			</Animated.View>
		</GestureDetector>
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
	trimming,
	frame,
	zoom,
}: {
	media: PickedMedia;
	muted: boolean;
	sending: boolean;
	range: ClipRange;
	onTrim: (range: ClipRange) => void;
	children: ReactNode;
	onBounds: (size: { width: number; height: number }) => void;
	clean: boolean;
	trimming: boolean;
	frame: { width: number; height: number };
	zoom: SharedValue<number>;
}) {
	const zoomStyle = useAnimatedStyle(() => ({
		transform: [{ scale: zoom.value }],
	}));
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
				<View
					pointerEvents="none"
					style={{
						position: "absolute",
						width: frame.width,
						height: frame.height,
						overflow: "hidden",
					}}
				>
					<Animated.View style={[StyleSheet.absoluteFill, zoomStyle]}>
						<VideoView
							player={player}
							style={StyleSheet.absoluteFill}
							contentFit="contain"
							surfaceType="textureView"
							nativeControls={false}
							fullscreenOptions={{ enable: false }}
							accessibilityLabel="Recorded video"
						/>
					</Animated.View>
				</View>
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
			{trimming &&
				!clean &&
				!sending &&
				(duration > 500 ? (
					<ClipTrim
						range={range}
						duration={duration}
						player={player}
						onChange={(next, ms) => {
							onTrim(next);
							seek(ms);
						}}
					/>
				) : (
					<Text style={styles.secondary}>
						{duration ? "Clip too short to trim" : "Loading duration…"}
					</Text>
				))}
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
		zoom: number,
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
	const sourceSize = photo ? photoSize : videoSize;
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
	const [trimming, setTrimming] = useState(false);
	const zoom = useSharedValue(1);
	const origin = useSharedValue(1);
	const pinchPreview = useSharedValue<PhotoSticker | null>(null);
	const [zoomLabel, setZoomLabel] = useState(1);
	const canZoom = !photo && !!cameraEditor?.editZoomedVideo && !!videoSize;
	const target = stickers.find((item) => item.id === selected);
	useLayoutEffect(() => {
		if (
			pinchPreview.value?.id === target?.id &&
			pinchPreview.value?.size === target?.size
		)
			pinchPreview.value = null;
	}, [pinchPreview, target]);
	const changeSticker = (next: PhotoSticker) =>
		setStickers((current) =>
			current.map((item) => (item.id === next.id ? next : item)),
		);
	// The detector covers the editor, including the area outside a fitted portrait
	// or landscape clip. Lock the touched sticker for the whole pinch.
	const frameRef = useAnimatedRef();
	const anchor = useSharedValue<PhotoSticker | null>(null);

	const pinch = Gesture.Pinch()
		.enabled(!clean && !sending && (stickers.length > 0 || canZoom))
		.onTouchesDown((event, manager) => {
			if (event.numberOfTouches !== 2) return;
			const box = measure(frameRef);
			if (!box) {
				manager.fail();
				return;
			}
			const hit = pinchHit(stickers, event.allTouches, box);
			if (!hit.inside || (!hit.item && !target && !canZoom)) {
				manager.fail();
				return;
			}
			anchor.value = hit.item ?? target ?? null;
		})
		.onStart(() => {
			origin.value = zoom.value;
			if (anchor.value) runOnJS(setSelected)(anchor.value.id);
		})
		.onUpdate((e) => {
			const item = anchor.value;
			if (item)
				pinchPreview.value = scaleSticker(item, item.size * e.scale, frame);
			else if (canZoom) zoom.value = clipZoom(origin.value, e.scale);
		})
		.onEnd((_, success) => {
			if (anchor.value) {
				if (success && pinchPreview.value)
					runOnJS(changeSticker)(pinchPreview.value);
				else pinchPreview.value = null;
			} else if (success) runOnJS(setZoomLabel)(zoom.value);
			else zoom.value = origin.value;
		});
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
				setTrimming(false);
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
		<Animated.View entering={toolFade} style={styles.photoTools}>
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
		<Animated.View
			ref={frameRef}
			collapsable={false}
			style={[styles.photo, { width: frame.width, height: frame.height }]}
			pointerEvents={sending || clean ? "none" : "auto"}
		>
			<Pressable
				accessible={false}
				style={StyleSheet.absoluteFill}
				onPress={() => {
					Keyboard.dismiss();
					setPicker(false);
					setSelected(null);
				}}
			/>
			{stickers.map((sticker) => (
				<PhotoDecoration
					key={sticker.id}
					sticker={sticker}
					width={frame.width}
					height={frame.height}
					selected={!clean && sticker.id === selected}
					onSelect={() => setSelected(sticker.id)}
					onChange={changeSticker}
					pinchPreview={pinchPreview}
					pinch={pinch}
				/>
			))}
		</Animated.View>
	);
	const rail = !clean && (
		<>
			<View pointerEvents="box-none" style={styles.photoRail}>
				{allowStickers && stickerButton}
				{!photo && !!cameraEditor?.editVideo && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Trim video"
						accessibilityState={{ expanded: trimming }}
						disabled={sending}
						style={[styles.tool, trimming && styles.toolSelected]}
						onPress={() => {
							Keyboard.dismiss();
							setPicker(false);
							setSelected(null);
							setTrimming(!trimming);
						}}
					>
						<Ionicons
							name="cut-outline"
							size={23}
							color={trimming ? "#0D1C17" : "white"}
						/>
					</Pressable>
				)}
				{canZoom && zoomLabel > 1 && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Reset video zoom"
						disabled={sending}
						style={styles.tool}
						onPress={() => {
							zoom.value = 1;
							setZoomLabel(1);
						}}
					>
						<Text variant="meta" style={styles.light}>
							{zoomLabel.toFixed(1)}×
						</Text>
					</Pressable>
				)}
				{selected !== null && selectionTools}
			</View>
			{picker && (
				<Animated.View entering={toolFade} style={styles.photoPalette}>
					{stickerPicker}
				</Animated.View>
			)}
		</>
	);
	const editor = (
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
							setTrimming(false);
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
					{rail}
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
					trimming={trimming}
					frame={frame}
					zoom={zoom}
				>
					{layers}
					{rail}
				</ReviewVideo>
			)}
			{frameError && (
				<Text variant="caption" style={styles.secondary}>
					Stickers are unavailable for this video.
				</Text>
			)}
			<View style={styles.footer}>
				{!clean && !picker && (target || canZoom) && (
					<Text variant="caption" style={styles.secondary}>
						{target
							? "Drag to move · Pinch to resize"
							: trimming
								? "Drag either end to trim"
								: "Pinch to zoom video"}
					</Text>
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
							onSend(caption.trim(), stickers, muted, range, zoom.value);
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
	return (
		<GestureDetector gesture={pinch}>
			<View collapsable={false} style={StyleSheet.absoluteFill}>
				{editor}
			</View>
		</GestureDetector>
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
