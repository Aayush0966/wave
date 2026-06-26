import Ionicons from "@expo/vector-icons/Ionicons";
import {
	type CameraType,
	CameraView,
	useCameraPermissions,
	useMicrophonePermissions,
} from "expo-camera";
import { File } from "expo-file-system";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	AppState,
	Linking,
	Modal,
	Platform,
	Pressable,
	StyleSheet,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/Text";
import { capturedMedia, type PickedMedia } from "@/lib/chat-media";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";

const presets = [
	{ id: "standard", label: "Standard", video: "1080p", bitrate: 8_000_000 },
	{ id: "night", label: "Low light", video: "1080p", bitrate: 8_000_000 },
	{ id: "data", label: "Data saver", video: "720p", bitrate: 4_000_000 },
] as const;

type Capture = {
	kind: "preparing" | "recording";
	hold: boolean;
	released: boolean;
	durationMs: number;
};
const white = "#FFFFFF";
const glass = "rgba(0,0,0,0.6)";

function Control({
	icon,
	label,
	onPress,
	disabled,
}: {
	icon: keyof typeof Ionicons.glyphMap;
	label: string;
	onPress: () => void;
	disabled?: boolean;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			disabled={disabled}
			onPress={onPress}
			style={({ pressed }) => ({
				width: 46,
				height: 46,
				borderRadius: 23,
				backgroundColor: glass,
				alignItems: "center",
				justifyContent: "center",
				opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
			})}
		>
			<Ionicons name={icon} color={white} size={22} />
		</Pressable>
	);
}

function deleteCapture(uri: string) {
	try {
		new File(uri).delete();
	} catch {}
}

export default function WaveCamera({
	onClose,
	onCapture,
}: {
	onClose: () => void;
	onCapture: (media: PickedMedia) => void;
}) {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const [permission, requestCamera] = useCameraPermissions();
	const [, requestMicrophone, readMicrophone] = useMicrophonePermissions();
	const [facing, setFacing] = useState<CameraType>("back");
	const [preset, setPreset] = useState<(typeof presets)[number]>(presets[0]);
	const [mode, setMode] = useState<"picture" | "video">("picture");
	const [muted, setMuted] = useState(false);
	const [live, setLive] = useState(true);
	const [ready, setReady] = useState(false);
	const [taking, setTaking] = useState(false);
	const [duration, setDuration] = useState(0);
	const [message, setMessage] = useState("");
	const camera = useRef<CameraView>(null);
	const capture = useRef<Capture | null>(null);
	const photo = useRef(false);
	const present = useRef(true);
	const active = useRef(true);
	const stopFallback = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);
	const openPermission = useRef(requestCamera);
	openPermission.current = requestCamera;

	useEffect(() => {
		present.current = true;
		const subscription = AppState.addEventListener("change", (state) => {
			active.current = state === "active";
			if (state === "active") {
				setLive(true);
				return;
			}
			camera.current?.stopRecording();
			// Keep Expo's camera mounted while a system permission dialog is on screen.
			if (state === "background") {
				setReady(false);
				setLive(false);
			}
		});
		const mountedCamera = () => camera.current;
		return () => {
			present.current = false;
			clearTimeout(stopFallback.current);
			mountedCamera()?.stopRecording();
			subscription.remove();
		};
	}, []);
	const askedCamera = useRef(false);
	useEffect(() => {
		if (
			!permission ||
			permission.granted ||
			!permission.canAskAgain ||
			askedCamera.current
		)
			return;
		askedCamera.current = true;
		void openPermission
			.current()
			.catch(() => setMessage("Couldn’t request camera access."));
	}, [permission]);

	const close = () => {
		present.current = false;
		camera.current?.stopRecording();
		onClose();
	};
	const reset = (error?: string) => {
		capture.current = null;
		clearTimeout(stopFallback.current);
		if (!present.current) return;
		setTaking(false);
		setReady(false);
		setMode("picture");
		setMessage(error ?? "");
	};
	const save = (uri: string, kind: "image" | "video", durationMs?: number) => {
		if (!present.current || !active.current) {
			deleteCapture(uri);
			return false;
		}
		try {
			const media = capturedMedia(uri, kind, durationMs);
			haptics.send();
			present.current = false;
			onCapture(media);
			return true;
		} catch (error) {
			deleteCapture(uri);
			setMessage(
				error instanceof Error ? error.message : "Couldn’t save the capture.",
			);
			return false;
		}
	};
	const snap = async () => {
		if (!ready || photo.current || capture.current || !camera.current) return;
		photo.current = true;
		setTaking(true);
		setMessage("");
		try {
			const result = await camera.current.takePictureAsync({
				quality: 0.88,
				exif: false,
			});
			if (result) save(result.uri, "image");
		} catch {
			if (present.current) setMessage("Couldn’t take the photo. Try again.");
		} finally {
			photo.current = false;
			if (present.current) setTaking(false);
		}
	};
	const armVideo = async (hold: boolean) => {
		if (!ready || photo.current || capture.current) return;
		const current: Capture = {
			kind: "preparing",
			hold,
			released: false,
			durationMs: 0,
		};
		capture.current = current;
		setTaking(true);
		setMessage("");
		haptics.lift();
		try {
			if (!muted && !(await readMicrophone()).granted) {
				const granted = (await requestMicrophone()).granted;
				if (!present.current) return;
				if (!granted) {
					setMuted(true);
					reset("Microphone off. You can record without sound.");
				} else
					reset(
						hold
							? "Hold again to record with sound."
							: "Tap Record video again to start.",
					);
				setReady(true);
				return;
			}
			if (!present.current || !active.current || current.released) {
				capture.current = null;
				if (present.current) setTaking(false);
				return;
			}
			setDuration(0);
			setReady(false);
			setMode("video");
		} catch {
			reset("Couldn’t start recording. Try again.");
			setReady(true);
		}
	};
	const release = () => {
		const current = capture.current;
		if (!current) return;
		current.released = true;
		if (current.kind !== "recording") return;
		if (current.durationMs > 0) camera.current?.stopRecording();
		else {
			clearTimeout(stopFallback.current);
			stopFallback.current = setTimeout(
				() => camera.current?.stopRecording(),
				850,
			);
		}
	};
	const readyForCapture = async () => {
		if (!present.current) return;
		setReady(true);
		const current = capture.current;
		if (mode !== "video" || !current || current.kind !== "preparing") return;
		if (current.released || !active.current || !camera.current) {
			reset();
			return;
		}
		current.kind = "recording";
		try {
			const result = await camera.current.recordAsync({
				maxDuration: 5 * 60,
				maxFileSize: 500 * 1024 * 1024,
				progressUpdateInterval: 0.2,
				...(Platform.OS === "ios" && { codec: "avc1" as const }),
			});
			if (result && save(result.uri, "video", current.durationMs || undefined))
				return;
			reset(
				result
					? undefined
					: "Couldn’t record a video. Try holding a little longer.",
			);
		} catch {
			reset("Couldn’t record a video. Try again.");
		}
	};

	const recording = mode === "video";
	const seconds = Math.floor(duration / 1000);
	const elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
	return (
		<Modal
			visible
			onRequestClose={close}
			animationType="fade"
			presentationStyle="fullScreen"
			statusBarTranslucent
			navigationBarTranslucent
		>
			<StatusBar style="light" />
			<View style={{ flex: 1, backgroundColor: "#08090C" }}>
				{permission?.granted && live && (
					<CameraView
						key={`${facing}:${mode}`}
						ref={camera}
						facing={facing}
						mode={mode}
						mirror={facing === "front"}
						mute={muted}
						enableTorch={preset.id === "night" && facing === "back"}
						videoQuality={preset.video}
						videoBitrate={preset.bitrate}
						onCameraReady={() => void readyForCapture()}
						onMountError={() =>
							reset("Camera unavailable. Close it and try again.")
						}
						onRecordingProgress={({ duration }) => {
							const current = capture.current;
							if (!current || current.kind !== "recording") return;
							current.durationMs = Math.round(duration * 1000);
							setDuration(current.durationMs);
							if (current.released && current.durationMs > 0) {
								clearTimeout(stopFallback.current);
								camera.current?.stopRecording();
							}
						}}
						style={StyleSheet.absoluteFill}
					/>
				)}
				<View
					pointerEvents="box-none"
					style={{
						flex: 1,
						paddingTop: insets.top + 10,
						paddingBottom: insets.bottom + 18,
						paddingHorizontal: 20,
					}}
				>
					<View className="flex-row items-center justify-between">
						<Control icon="close" label="Close camera" onPress={close} />
						<View
							style={{
								backgroundColor: glass,
								borderRadius: 18,
								paddingHorizontal: 14,
								paddingVertical: 7,
							}}
						>
							<Text
								variant="label"
								style={{ color: white, fontVariant: ["tabular-nums"] }}
							>
								{recording ? `●  ${elapsed}` : "Camera"}
							</Text>
						</View>
						<Control
							icon={muted ? "mic-off-outline" : "mic-outline"}
							label={muted ? "Enable video sound" : "Mute video sound"}
							disabled={taking}
							onPress={() => {
								haptics.tap();
								setMuted(!muted);
							}}
						/>
					</View>

					{permission && !permission.granted ? (
						<View className="flex-1 items-center justify-center gap-4 px-7">
							<Ionicons name="camera-outline" size={34} color={white} />
							<Text
								variant="title"
								style={{ color: white, textAlign: "center" }}
							>
								Camera access
							</Text>
							<Text
								variant="caption"
								style={{ color: "#C8CED8", textAlign: "center" }}
							>
								Allow camera access to take a photo or record a video in Wave.
							</Text>
							<Pressable
								accessibilityRole="button"
								onPress={() =>
									void (
										permission.canAskAgain
											? requestCamera()
											: Linking.openSettings()
									).catch(() => setMessage("Couldn’t open camera permissions."))
								}
								style={{
									backgroundColor: white,
									borderRadius: 24,
									paddingVertical: 12,
									paddingHorizontal: 20,
								}}
							>
								<Text variant="label" style={{ color: "#13171D" }}>
									{permission.canAskAgain ? "Allow camera" : "Open Settings"}
								</Text>
							</Pressable>
						</View>
					) : (
						<View pointerEvents="none" className="flex-1 justify-center">
							{!ready && !message && <ActivityIndicator color={white} />}
						</View>
					)}

					{!!message && (
						<Text
							variant="caption"
							accessibilityLiveRegion="polite"
							style={{
								color: white,
								backgroundColor: glass,
								borderRadius: 12,
								textAlign: "center",
								padding: 8,
								marginBottom: 10,
							}}
						>
							{message}
						</Text>
					)}
					{permission?.granted && (
						<View className="items-center gap-3">
							<View accessibilityRole="radiogroup" className="flex-row gap-2">
								{presets.map((choice) => (
									<Pressable
										key={choice.id}
										accessibilityRole="radio"
										accessibilityState={{
											checked: choice.id === preset.id,
											disabled: taking,
										}}
										disabled={taking}
										onPress={() => {
											haptics.tap();
											setPreset(choice);
										}}
										style={{
											backgroundColor: choice.id === preset.id ? white : glass,
											borderRadius: 18,
											minHeight: 36,
											justifyContent: "center",
											paddingHorizontal: 12,
										}}
									>
										<Text
											variant="meta"
											style={{
												color: choice.id === preset.id ? "#171A22" : white,
											}}
										>
											{choice.label}
										</Text>
									</Pressable>
								))}
							</View>
							<View className="w-full flex-row items-center justify-evenly">
								<Control
									icon={recording ? "stop" : "videocam-outline"}
									label={recording ? "Stop video" : "Record video"}
									disabled={!recording && (!ready || taking)}
									onPress={() => (recording ? release() : void armVideo(false))}
								/>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Take photo"
									accessibilityHint="Touch and hold to record a video"
									disabled={!ready && !taking}
									delayLongPress={230}
									onPress={() => {
										if (!recording) void snap();
									}}
									onLongPress={() => void armVideo(true)}
									onPressOut={release}
									style={({ pressed }) => ({
										width: 78,
										height: 78,
										padding: 5,
										borderRadius: 39,
										borderWidth: 3,
										borderColor: recording ? "#FF596E" : white,
										backgroundColor: glass,
										transform: [{ scale: pressed && !recording ? 0.94 : 1 }],
									})}
								>
									<View
										style={{
											flex: 1,
											borderRadius: recording ? 18 : 40,
											backgroundColor: recording
												? "#FF596E"
												: ready
													? white
													: colors.accent,
										}}
									/>
								</Pressable>
								<Control
									icon="camera-reverse-outline"
									label="Flip camera"
									disabled={!ready || taking}
									onPress={() => {
										haptics.tap();
										setReady(false);
										setFacing((value) => (value === "back" ? "front" : "back"));
									}}
								/>
							</View>
							<Text
								variant="caption"
								style={{
									color: white,
									backgroundColor: glass,
									borderRadius: 16,
									paddingHorizontal: 10,
									paddingVertical: 5,
								}}
							>
								{recording
									? capture.current?.hold
										? "Release to finish"
										: "Tap Stop to finish"
									: "Tap for photo · Hold for video"}
							</Text>
						</View>
					)}
				</View>
			</View>
		</Modal>
	);
}
