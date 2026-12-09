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
		video.play();
	});
	const loaded = useEvent(player, "sourceLoad");
	const { status } = useEvent(player, "statusChange", {
		status: player.status,
	});
	useEffect(() => {
		player.muted = muted;
	}, [muted, player]);
	useEffect(() => {
		if (sending) player.pause();
	}, [player, sending]);
	const duration = videoDurationLabel(
		loaded?.duration ? loaded.duration * 1000 : media.durationMs,
	);
	return (
		<>
			<VideoView
				player={player}
				style={StyleSheet.absoluteFill}
				contentFit="contain"
				surfaceType="textureView"
				nativeControls
				fullscreenOptions={{ enable: false }}
				accessibilityLabel="Recorded video"
			/>
			{duration && (
				<View pointerEvents="none" style={styles.duration}>
					<Text variant="caption" style={styles.light}>
						{duration}
					</Text>
				</View>
			)}
			{status === "error" && (
				<View pointerEvents="none" style={styles.previewError}>
					<Text variant="caption" style={styles.light}>
						Couldn’t play this preview.
					</Text>
				</View>
			)}
		</>
	);
}

export default function CameraReview({
	preview,
	editingAvailable,
	sending,
	error,
	onRetake,
	onSend,
}: {
	preview: CapturedPreview;
	editingAvailable: boolean;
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
			behavior={Platform.OS === "ios" ? "padding" : undefined}
			style={[
				styles.screen,
				{
					paddingTop: insets.top + 8,
					paddingBottom: Math.max(12, insets.bottom),
				},
			]}
		>
			<View style={styles.header}>
				<Pressable
					accessibilityRole="button"
					disabled={sending}
					onPress={onRetake}
					style={styles.tool}
				>
					<Ionicons name="arrow-back" size={18} color={textColor} />
					<Text variant="label" style={styles.light}>
						Retake
					</Text>
				</Pressable>
				{photo && editingAvailable && (
					<Pressable
						accessibilityRole="button"
						accessibilityState={{ expanded: picker }}
						disabled={sending}
						onPress={() => {
							Keyboard.dismiss();
							setPicker(!picker);
						}}
						style={styles.tool}
					>
						<Ionicons name="happy-outline" size={19} color={textColor} />
						<Text variant="label" style={styles.light}>
							Stickers
						</Text>
					</Pressable>
				)}
				{preview.hasAudio && editingAvailable && (
					<Pressable
						accessibilityRole="button"
						accessibilityState={{ selected: muted }}
						disabled={sending}
						onPress={() => setMuted(!muted)}
						style={styles.tool}
					>
						<Ionicons
							name={muted ? "volume-mute-outline" : "volume-high-outline"}
							size={18}
							color={textColor}
						/>
						<Text variant="label" style={styles.light}>
							{muted ? "Restore sound" : "Mute video"}
						</Text>
					</Pressable>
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
				{!editingAvailable && (photo || preview.hasAudio) && (
					<Text variant="caption" style={styles.secondary}>
						{photo
							? "Install the latest Wave build to add photo stickers."
							: "Install the latest Wave build to remove video sound."}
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
						style={({ pressed }) => [styles.send, pressed && styles.pressed]}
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
	screen: {
		flex: 1,
		backgroundColor: "#090B0F",
		paddingHorizontal: 14,
		gap: 10,
	},
	header: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
	},
	tool: {
		flexDirection: "row",
		alignItems: "center",
		gap: 7,
		minHeight: 44,
		borderRadius: 22,
		paddingHorizontal: 13,
		backgroundColor: "#1C2028",
		borderWidth: 1,
		borderColor: "#343B48",
	},
	stage: {
		flex: 1,
		minHeight: 0,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: 16,
		overflow: "hidden",
		backgroundColor: "#000000",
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
	duration: {
		position: "absolute",
		top: 10,
		right: 10,
		backgroundColor: "#101319ED",
		borderRadius: 16,
		paddingHorizontal: 10,
		paddingVertical: 4,
	},
	previewError: { backgroundColor: "#101319ED", borderRadius: 10, padding: 8 },
	footer: { gap: 8 },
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
		minHeight: 46,
		maxHeight: 104,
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
		minWidth: 86,
		minHeight: 46,
		paddingHorizontal: 12,
		borderRadius: 23,
		backgroundColor: "#99F0C8",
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
