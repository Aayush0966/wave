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

type Recording = {
	started: boolean;
	released: boolean;
	stopped: boolean;
	durationMs: number;
};
const isIOS = Platform.OS === "ios";
const holdDelay = 200;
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
	const insets = useSafeAreaInsets();
	const [permission, requestCamera] = useCameraPermissions();
	const [microphone, requestMicrophone] = useMicrophonePermissions();
	const [facing, setFacing] = useState<CameraType>("back");
	const [videoMode, setVideoMode] = useState(isIOS);
	const [torch, setTorch] = useState(false);
	const [muted, setMuted] = useState(false);
	const [live, setLive] = useState(true);
	const [ready, setReady] = useState(false);
	const [taking, setTaking] = useState(false);
	const [recording, setRecording] = useState(false);
	const [seconds, setSeconds] = useState(0);
	const [message, setMessage] = useState("");
	const camera = useRef<CameraView>(null);
	const capture = useRef<Recording | null>(null);
	const photo = useRef(false);
	const present = useRef(true);
	const active = useRef(true);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const openPermission = useRef(requestCamera);
	openPermission.current = requestCamera;

	useEffect(() => {
		present.current = true;
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") {
				active.current = true;
				setLive(true);
			} else if (state === "background") {
				active.current = false;
				clearTimeout(timer.current);
				capture.current = null;
				camera.current?.stopRecording();
				setReady(false);
				setTaking(false);
				setRecording(false);
				setVideoMode(isIOS);
				setLive(false);
			}
		});
		return () => {
			present.current = false;
			clearTimeout(timer.current);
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
	const resetVideo = (error?: string) => {
		capture.current = null;
		clearTimeout(timer.current);
		if (!present.current || !active.current) return;
		setTaking(false);
		setRecording(false);
		if (!isIOS) {
			setReady(false);
			setVideoMode(false);
		}
		if (error !== undefined) setMessage(error);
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
		if (
			!ready ||
			!active.current ||
			photo.current ||
			capture.current ||
			!camera.current
		)
			return;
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
			if (present.current && active.current) setTaking(false);
		}
	};
	const stop = (current: Recording) => {
		if (capture.current !== current || current.stopped) return;
		current.stopped = true;
		clearTimeout(timer.current);
		camera.current?.stopRecording();
	};
	const finishOnFirstFrame = (current: Recording) => {
		if (current.durationMs > 0) stop(current);
		else {
			// Give the recorder time to produce a frame if the shutter was released
			// during setup. On normal holds, recording stops on release.
			clearTimeout(timer.current);
			timer.current = setTimeout(() => stop(current), 350);
		}
	};
	const startVideo = async (current: Recording) => {
		const view = camera.current;
		if (!view || current.started || !present.current || !active.current) return;
		clearTimeout(timer.current);
		current.started = true;
		try {
			const promise = view.recordAsync({
				maxDuration: 5 * 60,
				maxFileSize: 500 * 1024 * 1024,
				progressUpdateInterval: 0.1,
				...(isIOS && { codec: "avc1" as const }),
			});
			if (current.released) finishOnFirstFrame(current);
			const result = await promise;
			if (capture.current !== current) {
				if (result) deleteCapture(result.uri);
				return;
			}
			if (result && save(result.uri, "video", current.durationMs || undefined))
				return;
			resetVideo(
				result ? undefined : "Couldn’t record a video. Try holding longer.",
			);
		} catch {
			if (capture.current === current)
				resetVideo("Couldn’t record a video. Try again.");
		}
	};
	const armVideo = () => {
		if (!ready || !active.current || photo.current || capture.current) return;
		const current: Recording = {
			started: false,
			released: false,
			stopped: false,
			durationMs: 0,
		};
		capture.current = current;
		setTaking(true);
		setRecording(true);
		setSeconds(0);
		setMessage("");
		haptics.lift();
		if (isIOS) {
			void startVideo(current);
		} else {
			// CameraX switches its capture output in place, preserving the preview view.
			setReady(false);
			setVideoMode(true);
			timer.current = setTimeout(() => {
				if (capture.current === current && !current.started)
					resetVideo("Couldn’t start recording. Try again.");
			}, 4000);
		}
	};
	const release = () => {
		const current = capture.current;
		if (!current || current.released) return;
		current.released = true;
		if (current.started) finishOnFirstFrame(current);
	};
	const cameraReady = () => {
		if (!present.current || !active.current) return;
		setReady(true);
		const current = capture.current;
		if (videoMode && current) void startVideo(current);
	};
	const soundOn = microphone?.granted === true && !muted;
	const toggleSound = async () => {
		if (microphone?.granted) {
			setMuted((value) => !value);
			return;
		}
		try {
			if (microphone?.canAskAgain === false) await Linking.openSettings();
			else if ((await requestMicrophone()).granted) setMuted(false);
			else if (present.current)
				setMessage(
					"Recording without sound. Enable microphone access for sound.",
				);
		} catch {
			if (present.current) setMessage("Couldn’t open microphone permissions.");
		}
	};
	const elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
	return (
		<Modal
			visible
			onRequestClose={close}
			animationType="none"
			presentationStyle="fullScreen"
			statusBarTranslucent
			navigationBarTranslucent
		>
			<StatusBar style="light" />
			<View style={{ flex: 1, backgroundColor: "#08090C" }}>
				{permission?.granted && live && (
					<CameraView
						key={facing}
						ref={camera}
						facing={facing}
						mode={videoMode ? "video" : "picture"}
						mirror={facing === "front"}
						mute={!soundOn}
						animateShutter={false}
						enableTorch={torch && facing === "back"}
						videoQuality="720p"
						videoBitrate={4_000_000}
						onCameraReady={cameraReady}
						onMountError={() => {
							setReady(false);
							if (capture.current)
								resetVideo("Camera unavailable. Close it and try again.");
							else setMessage("Camera unavailable. Close it and try again.");
						}}
						onRecordingProgress={({ duration }) => {
							const current = capture.current;
							if (!current?.started || current.stopped) return;
							current.durationMs = Math.round(duration * 1000);
							setSeconds(Math.floor(duration));
							if (current.released && current.durationMs > 0) stop(current);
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
						{recording && (
							<View className="rounded-full bg-black/70 px-4 py-2">
								<Text
									variant="label"
									style={{ color: white, fontVariant: ["tabular-nums"] }}
								>
									● {elapsed}
								</Text>
							</View>
						)}
						{permission?.granted ? (
							<View className="flex-row gap-2">
								{facing === "back" && (
									<Control
										icon={torch ? "flash" : "flash-off-outline"}
										label={torch ? "Turn light off" : "Turn light on"}
										disabled={!ready || taking}
										onPress={() => setTorch((value) => !value)}
									/>
								)}
								<Control
									icon={soundOn ? "mic-outline" : "mic-off-outline"}
									label={soundOn ? "Mute video sound" : "Enable video sound"}
									disabled={!ready || taking}
									onPress={() => void toggleSound()}
								/>
								<Control
									icon="camera-reverse-outline"
									label="Flip camera"
									disabled={!ready || taking}
									onPress={() => {
										setReady(false);
										setMessage("");
										setFacing((value) => (value === "back" ? "front" : "back"));
									}}
								/>
							</View>
						) : (
							<View />
						)}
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
							{!ready && !taking && !message && (
								<ActivityIndicator color={white} />
							)}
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
						<View className="items-center">
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Take photo"
								accessibilityHint="Touch and hold to record a video"
								disabled={!ready && !taking}
								delayLongPress={holdDelay}
								onPress={() => void snap()}
								onLongPress={armVideo}
								onPressOut={release}
								style={({ pressed }) => ({
									width: 78,
									height: 78,
									padding: 5,
									borderRadius: 39,
									borderWidth: 3,
									borderColor: recording ? "#FF596E" : white,
									backgroundColor: glass,
									opacity: !ready && !taking ? 0.5 : 1,
									transform: [{ scale: pressed && !recording ? 0.94 : 1 }],
								})}
							>
								<View
									style={{
										flex: 1,
										borderRadius: 40,
										backgroundColor: recording ? "#FF596E" : white,
									}}
								/>
							</Pressable>
						</View>
					)}
				</View>
			</View>
		</Modal>
	);
}
