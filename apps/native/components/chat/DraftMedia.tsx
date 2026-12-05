import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useRef, useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { Text } from "@/components/ui/Text";
import { useVideoThumbnail } from "@/hooks/useVideoThumbnail";
import { videoDurationLabel } from "@/lib/camera-capture";
import { cameraEditor, deleteCapture, renderEdits } from "@/lib/camera-editing";
import { capturedMedia, type PickedMedia } from "@/lib/chat-media";
import { useTheme } from "@/lib/theme";
import { playLocalClip } from "@/lib/video-buffer";
import CameraReview from "./CameraReview";

function VideoPreview({ uri }: { uri: string }) {
	const player = useVideoPlayer(uri, playLocalClip);
	return (
		<VideoView
			player={player}
			nativeControls
			contentFit="contain"
			style={{ flex: 1 }}
			accessibilityLabel="Selected video"
		/>
	);
}

export default function DraftMedia({
	files,
	onRemove,
	onEdit,
}: {
	files: PickedMedia[];
	onRemove: (index: number) => void;
	onEdit: (index: number, media: PickedMedia) => void;
}) {
	const { colors } = useTheme();
	const editor = cameraEditor;
	const [index, setIndex] = useState<number | null>(null);
	const [editing, setEditing] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const busy = useRef(false);
	const first = files[0];
	const poster = useVideoThumbnail(
		first?.uri ?? "",
		true,
		first?.kind === "video",
	);
	if (!first) return null;
	const active = files[index ?? 0] ?? first;
	const video = first.kind === "video";
	const editable =
		!!cameraEditor?.editVideo &&
		active.uri.startsWith("file:") &&
		(active.kind === "video" ||
			active.type === "image/jpeg" ||
			active.type === "image/png");
	const directEdit = files.length === 1 && editable;
	const finishEditing = () => {
		setEditing(false);
		if (directEdit) setIndex(null);
	};
	const close = () => {
		if (busy.current) return;
		if (editing) finishEditing();
		else setIndex(null);
	};
	const title =
		files.length > 1
			? `Preview ${files.length} items`
			: video
				? directEdit
					? "Edit video"
					: "Preview video"
				: first.gifId || first.type === "image/gif"
					? "Preview GIF"
					: directEdit
						? "Edit photo"
						: "Preview photo";
	return (
		<View className="flex-1">
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={title}
				onPress={() => {
					setError("");
					setEditing(directEdit);
					setIndex(0);
				}}
				className="flex-row items-center gap-3 active:opacity-70"
			>
				<View
					style={{
						height: 56,
						width: 56,
						borderRadius: 10,
						overflow: "hidden",
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: colors.accentSoft,
					}}
				>
					{(!video || poster) && (
						<Image
							source={video ? poster : first.uri}
							style={{ position: "absolute", inset: 0 }}
							contentFit="cover"
						/>
					)}
					{video && (
						<View
							style={{ borderRadius: 18, padding: 7, backgroundColor: "#0009" }}
						>
							<Ionicons name="play" size={18} color="white" />
						</View>
					)}
				</View>
				<View className="flex-1">
					<Text variant="label">{title}</Text>
					<Text variant="caption" tone="muted" numberOfLines={1}>
						{videoDurationLabel(first.durationMs) ?? first.name}
					</Text>
				</View>
			</Pressable>
			{index !== null && (
				<Modal
					visible
					onRequestClose={close}
					animationType="fade"
					hardwareAccelerated
				>
					<GestureHandlerRootView style={{ flex: 1 }}>
						<SafeAreaProvider style={{ flex: 1, backgroundColor: "#090B0E" }}>
							{editing && editor ? (
								<CameraReview
									draft
									preview={{ media: active, hasAudio: active.kind === "video" }}
									stickersAvailable
									muteAvailable
									sending={saving}
									error={error}
									onRetake={close}
									onSend={async (_, stickers, muted, range, zoom) => {
										if (busy.current) return;
										busy.current = true;
										setSaving(true);
										setError("");
										let output: string | undefined;
										try {
											output = await renderEdits(
												active.uri,
												active.kind === "video",
												stickers,
												muted,
												range,
												(uri, layers) => editor.decoratePhoto(uri, layers),
												zoom,
											);
											if (output)
												onEdit(
													index,
													capturedMedia(
														output,
														active.kind === "video" ? "video" : "image",
														range.endMs
															? range.endMs - range.startMs
															: active.durationMs,
													),
												);
											finishEditing();
										} catch {
											if (output) deleteCapture(output);
											setError(
												"Couldn’t apply these edits. Your original is unchanged.",
											);
										} finally {
											busy.current = false;
											setSaving(false);
										}
									}}
								/>
							) : (
								<SafeAreaView style={{ flex: 1 }}>
									<View className="flex-row items-center justify-between px-3">
										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Close preview"
											onPress={close}
											className="h-12 w-12 items-center justify-center"
										>
											<Ionicons name="close" color="white" size={24} />
										</Pressable>
										<Text variant="label" style={{ color: "white" }}>
											{index + 1} / {files.length}
										</Text>
										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Remove this item"
											onPress={() => {
												if (files.length === 1) close();
												else setIndex(Math.min(index, files.length - 2));
												onRemove(index);
											}}
											className="h-12 w-12 items-center justify-center"
										>
											<Ionicons name="trash-outline" color="white" size={22} />
										</Pressable>
										{editable && (
											<Pressable
												accessibilityRole="button"
												onPress={() => {
													setError("");
													setEditing(true);
												}}
												className="rounded-full bg-white/15 px-4 py-3"
											>
												<Text variant="label" style={{ color: "white" }}>
													Edit
												</Text>
											</Pressable>
										)}
									</View>
									{active.kind === "video" ? (
										<VideoPreview key={active.uri} uri={active.uri} />
									) : (
										<Image
											key={active.uri}
											source={active.uri}
											contentFit="contain"
											style={{ flex: 1 }}
											accessibilityLabel="Selected photo"
										/>
									)}
									<View className="flex-row items-center justify-between px-4 py-2">
										{([-1, 1] as const).map((step) => {
											const disabled =
												index + step < 0 || index + step >= files.length;
											return (
												<Pressable
													key={step}
													accessibilityLabel={
														step < 0 ? "Previous item" : "Next item"
													}
													accessibilityRole="button"
													disabled={disabled}
													style={{ opacity: disabled ? 0 : 1 }}
													className="h-12 w-12 items-center justify-center"
													onPress={() => setIndex(index + step)}
												>
													<Ionicons
														name={step < 0 ? "chevron-back" : "chevron-forward"}
														size={24}
														color="white"
													/>
												</Pressable>
											);
										})}
										<View className="absolute inset-x-16 flex-row items-center justify-center gap-2">
											<Pressable
												accessibilityRole="button"
												onPress={close}
												className="rounded-full px-6 py-3"
												style={{ backgroundColor: "#A4EACA" }}
											>
												<Text variant="label" style={{ color: "#10231D" }}>
													Done
												</Text>
											</Pressable>
										</View>
									</View>
								</SafeAreaView>
							)}
						</SafeAreaProvider>
					</GestureHandlerRootView>
				</Modal>
			)}
		</View>
	);
}
