import Ionicons from "@expo/vector-icons/Ionicons";
import { requireOptionalNativeModule } from "expo";
import {
	type CameraType,
	CameraView,
	useCameraPermissions,
	useMicrophonePermissions,
} from "expo-camera";
import { StatusBar } from "expo-status-bar";
import {
	type ComponentPropsWithRef,
	type Ref,
	useCallback,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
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
import {
	Gesture,
	GestureDetector,
	GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
	interpolate,
	interpolateColor,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import {
	SafeAreaProvider,
	useSafeAreaInsets,
} from "react-native-safe-area-context";
import { Text } from "@/components/ui/Text";
import {
	type ClipRange,
	cameraZoom,
	fittedPhoto,
	type PhotoSticker,
	shutterAction,
} from "@/lib/camera-capture";
import {
	cameraEditor,
	canMuteCameraVideo,
	canRenderCameraStickers,
	deleteCapture,
	renderEdits,
} from "@/lib/camera-editing";
import { capturedMedia, type PickedMedia } from "@/lib/chat-media";
import { haptics } from "@/lib/haptics";
import { ensureMicrophonePermission } from "@/lib/microphone-permission";
import CameraReview, { type CapturedPreview } from "./CameraReview";
import CameraStickerExport, {
	type CameraStickerJob,
} from "./CameraStickerExport";

type Recording = {
	started: boolean;
	released: boolean;
	stopped: boolean;
	durationMs: number;
};
const isIOS = Platform.OS === "ios";
const isAndroid = Platform.OS === "android";
const unifiedCamera =
	isAndroid &&
	requireOptionalNativeModule<{ supportsUnifiedCamera?: boolean }>("ExpoCamera")
		?.supportsUnifiedCamera;
const holdDelay = 160;
const white = "#FFFFFF";
const glass = "rgba(13, 15, 20, 0.92)";
const recordingRed = "#FF526B";

function Control({
	icon,
	label,
	onPress,
	disabled,
	selected,
}: {
	icon: keyof typeof Ionicons.glyphMap;
	label: string;
	onPress: () => void;
	disabled?: boolean;
	selected?: boolean;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled, selected }}
			disabled={disabled}
			onPress={onPress}
			android_ripple={{ color: "#FFFFFF26", borderless: false }}
			style={[styles.control, selected && styles.controlSelected]}
		>
			<Ionicons
				name={icon}
				color={selected ? "#151820" : disabled ? "#ADB2BF" : white}
				size={21}
			/>
		</Pressable>
	);
}

function Shutter({
	tapVideo,
	ready,
	taking,
	recording,
	onPhoto,
	onHold,
	onRelease,
	onTouchStart,
	onZoomDrag,
}: {
	tapVideo: boolean;
	ready: boolean;
	taking: boolean;
	recording: boolean;
	onPhoto: () => void;
	onHold: () => void;
	onRelease: () => void;
	onTouchStart: (pageY: number) => void;
	onZoomDrag: (pageY: number) => void;
}) {
	const touch = useRef<{
		id: number;
		x: number;
		y: number;
		held: boolean;
		dragged: boolean;
		recording: boolean;
	} | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);
	const pressed = useSharedValue(0);
	const video = useSharedValue(0);
	useEffect(() => {
		video.value = withTiming(recording ? 1 : 0, { duration: 160 });
	}, [recording, video]);
	const ring = useAnimatedStyle(() => ({
		borderColor: interpolateColor(
			video.value,
			[0, 1],
			[tapVideo ? recordingRed : white, recordingRed],
		),
		transform: [{ scale: 1 - pressed.value * 0.07 + video.value * 0.05 }],
	}));
	const disc = useAnimatedStyle(() => ({
		backgroundColor: interpolateColor(
			video.value,
			[0, 1],
			[tapVideo ? recordingRed : white, recordingRed],
		),
		borderRadius: interpolate(video.value, [0, 1], [31, 13]),
		transform: [{ scale: interpolate(video.value, [0, 1], [1, 0.57]) }],
	}));
	const disabled = !ready && !taking;
	const finish = (cancelled: boolean) => {
		const current = touch.current;
		if (!current) return;
		touch.current = null;
		clearTimeout(timer.current);
		pressed.value = withSpring(0, { damping: 16, stiffness: 260 });
		const action = shutterAction({ ...current, tapVideo, cancelled });
		if (action === "stop") onRelease();
		if (action === "photo") onPhoto();
		if (action === "start") onHold();
	};
	// Keep the responder through the entire zoom stroke, even far outside the shutter.
	return (
		<View
			accessible
			accessibilityActions={[{ name: "activate" }]}
			onAccessibilityAction={({ nativeEvent }) => {
				if (!disabled && nativeEvent.actionName === "activate")
					(tapVideo ? (recording ? onRelease : onHold) : onPhoto)();
			}}
			accessibilityRole="button"
			accessibilityLabel={
				tapVideo ? (recording ? "Finish video" : "Record video") : "Take photo"
			}
			accessibilityHint={
				tapVideo
					? "Tap to start or finish recording"
					: "Hold for video, slide up or down to zoom, then release to stop"
			}
			accessibilityState={{ busy: taking, disabled }}
			onStartShouldSetResponder={() => !disabled}
			onResponderTerminationRequest={() => false}
			onResponderGrant={({ nativeEvent: e }) => {
				const current = {
					id: e.identifier,
					x: e.pageX,
					y: e.pageY,
					held: false,
					dragged: false,
					recording,
				};
				touch.current = current;
				onTouchStart(e.pageY);
				pressed.value = withTiming(1, { duration: 75 });
				if (!tapVideo)
					timer.current = setTimeout(() => {
						if (touch.current !== current) return;
						current.held = true;
						onHold();
					}, holdDelay);
			}}
			onResponderMove={({ nativeEvent }) => {
				const current = touch.current;
				if (!current) return;
				const finger = nativeEvent.touches.find(
					(t) => t.identifier === current.id,
				);
				if (!finger) return;
				if (Math.hypot(finger.pageX - current.x, finger.pageY - current.y) > 10)
					current.dragged = true;
				if (current.dragged) onZoomDrag(finger.pageY);
			}}
			onResponderEnd={({ nativeEvent }) => {
				if (
					nativeEvent.touches.length &&
					nativeEvent.identifier === touch.current?.id
				)
					finish(false);
			}}
			onResponderRelease={() => finish(false)}
			onResponderTerminate={() => finish(true)}
			style={styles.shutterTouch}
		>
			<Animated.View
				pointerEvents="none"
				style={[
					styles.shutterRing,
					!ready && !taking && styles.shutterWaiting,
					ring,
				]}
			>
				<Animated.View style={[styles.shutterDisc, disc]} />
			</Animated.View>
		</View>
	);
}

// Keep high-frequency zoom updates local to the viewfinder. Only the latest
// sample in a display frame is useful to the native camera.
function Viewfinder({
	control,
	initialZoom,
	...props
}: ComponentPropsWithRef<typeof CameraView> & {
	control: Ref<(value: number) => void>;
	initialZoom: number;
}) {
	const [zoom, setZoom] = useState(initialZoom);
	const pending = useRef<number | null>(null);
	const latest = useRef(initialZoom);
	useImperativeHandle(
		control,
		() => (value) => {
			latest.current = value;
			if (pending.current !== null) return;
			pending.current = requestAnimationFrame(() => {
				pending.current = null;
				setZoom(latest.current);
			});
		},
		[],
	);
	useEffect(
		() => () => {
			if (pending.current !== null) cancelAnimationFrame(pending.current);
		},
		[],
	);
	return <CameraView {...props} zoom={zoom} />;
}

export default function WaveCamera({
	onClose,
	onSend,
}: {
	onClose: () => void;
	onSend: (media: PickedMedia, caption: string) => Promise<void>;
}) {
	const insets = useSafeAreaInsets();
	const [permission, requestCamera] = useCameraPermissions();
	const [microphone, , refreshMicrophone] = useMicrophonePermissions();
	const [facing, setFacing] = useState<CameraType>("back");
	const [videoMode, setVideoMode] = useState(isIOS);
	const [tapVideo, setTapVideo] = useState(false);
	const tapVideoRef = useRef(false);
	const unifiedReady = useRef(false);
	const [torch, setTorch] = useState(false);
	const [muted, setMuted] = useState(false);
	const [live, setLive] = useState(true);
	const [ready, setReady] = useState(false);
	const [zoom, setZoom] = useState(0);
	const control = useRef<((value: number) => void) | null>(null);
	const zoomRef = useRef(0);
	const pinchStart = useRef(0);
	const shutterStart = useRef({ zoom: 0, y: 0 });
	const [preview, setPreview] = useState<CapturedPreview | null>(null);
	const reviewFile = useRef<string | null>(null);
	const [sending, setSending] = useState(false);
	const [reviewError, setReviewError] = useState("");
	const [stickerJob, setStickerJob] = useState<CameraStickerJob | null>(null);
	const stickerCancellation = useRef<(() => void) | null>(null);
	const [previewBounds, setPreviewBounds] = useState({ width: 0, height: 0 });
	const framing = fittedPhoto(previewBounds, { width: 9, height: 16 });
	const sendInProgress = useRef(false);
	const [taking, setTaking] = useState(false);
	const [recording, setRecording] = useState(false);
	const [finishing, setFinishing] = useState(false);
	const [seconds, setSeconds] = useState<number | null>(null);
	const [message, setMessage] = useState("");
	const camera = useRef<CameraView>(null);
	const capture = useRef<Recording | null>(null);
	const photo = useRef(false);
	const present = useRef(true);
	const active = useRef(true);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const openPermission = useRef(requestCamera);
	openPermission.current = requestCamera;

	const changeZoom = useCallback((value: number) => {
		const next = cameraZoom(value);
		if (zoomRef.current === next) return;
		zoomRef.current = next;
		control.current?.(next);
	}, []);
	const flipCamera = useCallback(() => {
		if (!ready || taking || recording) return;
		haptics.tap();
		unifiedReady.current = false;
		setReady(false);
		setMessage("");
		changeZoom(0);
		setZoom(0);
		setFacing((value) => (value === "back" ? "front" : "back"));
	}, [ready, taking, recording, changeZoom]);
	const pinch = useMemo(
		() =>
			Gesture.Pinch()
				.runOnJS(true)
				.onBegin(() => {
					pinchStart.current = zoomRef.current;
				})
				.onUpdate(({ scale }) =>
					changeZoom(pinchStart.current + Math.log2(scale) * 0.35),
				)
				.onFinalize(() => setZoom(zoomRef.current)),
		[changeZoom],
	);
	const doubleTap = useMemo(
		() =>
			Gesture.Tap()
				.numberOfTaps(2)
				.runOnJS(true)
				.onEnd(() => flipCamera()),
		[flipCamera],
	);
	const cameraGestures = useMemo(
		() => Gesture.Simultaneous(pinch, doubleTap),
		[pinch, doubleTap],
	);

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
				unifiedReady.current = false;
				setReady(false);
				setTaking(false);
				setRecording(false);
				setFinishing(false);
				setVideoMode(isIOS || tapVideoRef.current);
				setLive(false);
			}
		});
		return () => {
			present.current = false;
			clearTimeout(timer.current);
			stickerCancellation.current?.();
			if (reviewFile.current && !sendInProgress.current)
				deleteCapture(reviewFile.current);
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
		if (sendInProgress.current) return;
		present.current = false;
		camera.current?.stopRecording();
		onClose();
	};
	const retake = () => {
		if (sendInProgress.current) return;
		if (reviewFile.current) deleteCapture(reviewFile.current);
		reviewFile.current = null;
		capture.current = null;
		unifiedReady.current = false;
		setReady(false);
		setTaking(false);
		setRecording(false);
		setFinishing(false);
		setVideoMode(isIOS || tapVideoRef.current);
		setMessage("");
		setReviewError("");
		setPreview(null);
	};
	const resetVideo = (error?: string) => {
		capture.current = null;
		clearTimeout(timer.current);
		if (!present.current || !active.current) return;
		setTaking(false);
		setRecording(false);
		setFinishing(false);
		if (!isIOS && !unifiedReady.current && !tapVideo) {
			setReady(false);
			setVideoMode(false);
		}
		if (error !== undefined) setMessage(error);
	};
	const reviewCapture = (
		uri: string,
		kind: "image" | "video",
		details: Omit<CapturedPreview, "media"> = {},
		durationMs?: number,
	) => {
		if (!present.current || !active.current) {
			deleteCapture(uri);
			return false;
		}
		try {
			const media = capturedMedia(uri, kind, durationMs);
			haptics.send();
			reviewFile.current = uri;
			setReviewError("");
			setPreview({ media, ...details });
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
			if (result)
				reviewCapture(result.uri, "image", {
					photoSize: { width: result.width, height: result.height },
				});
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
			if (
				result &&
				reviewCapture(
					result.uri,
					"video",
					{ hasAudio: soundOn },
					current.durationMs || undefined,
				)
			)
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
		setSeconds(null);
		setMessage("");
		haptics.lift();
		if (isIOS || unifiedReady.current || videoMode) {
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
		setFinishing(true);
		if (current.started) finishOnFirstFrame(current);
	};
	const cameraReady = (capabilities?: { unifiedCapture?: boolean }) => {
		if (!present.current || !active.current) return;
		unifiedReady.current = capabilities?.unifiedCapture === true;
		setReady(true);
		const current = capture.current;
		if ((videoMode || unifiedReady.current) && current)
			void startVideo(current);
	};
	const soundOn = microphone?.granted === true && !muted;
	const toggleSound = async () => {
		if (microphone?.granted) {
			setMuted((value) => !value);
			return;
		}
		try {
			if (microphone?.canAskAgain === false) await Linking.openSettings();
			else {
				const permission = await ensureMicrophonePermission();
				await refreshMicrophone();
				if (permission.granted) setMuted(false);
				else if (present.current)
					setMessage("Enable microphone access in Settings to record sound.");
			}
		} catch {
			if (present.current) setMessage("Couldn’t open microphone permissions.");
		}
	};
	const renderStickers = async (
		uri: string,
		stickers: Omit<PhotoSticker, "id">[],
	) => {
		if (cameraEditor) return cameraEditor.decoratePhoto(uri, stickers);
		if (!canRenderCameraStickers)
			throw new Error("Photo editing is unavailable on this device.");
		let timeout: ReturnType<typeof setTimeout> | undefined;
		try {
			return await new Promise<string>((resolve, reject) => {
				stickerCancellation.current = () =>
					reject(new Error("Photo editing was cancelled."));
				timeout = setTimeout(
					() => reject(new Error("Couldn’t apply the stickers. Try again.")),
					12_000,
				);
				setStickerJob({
					uri,
					stickers,
					resolve: (output) => {
						if (stickerCancellation.current) resolve(output);
						else deleteCapture(output);
					},
					reject,
				});
			});
		} finally {
			clearTimeout(timeout);
			stickerCancellation.current = null;
			if (present.current) setStickerJob(null);
		}
	};
	const sendCapture = async (
		caption: string,
		stickers: PhotoSticker[],
		muted: boolean,
		range: ClipRange,
		zoom: number,
	) => {
		if (!preview || sendInProgress.current) return;
		const original = preview.media;
		let editedUri: string | undefined;
		let submitted = false;
		sendInProgress.current = true;
		setSending(true);
		setReviewError("");
		try {
			editedUri = await renderEdits(
				original.uri,
				original.kind === "video",
				stickers,
				muted,
				range,
				renderStickers,
				zoom,
			);
			if (!present.current) return;
			const media = editedUri
				? capturedMedia(
						editedUri,
						original.kind === "video" ? "video" : "image",
						range.endMs ? range.endMs - range.startMs : original.durationMs,
					)
				: original;
			await onSend(media, caption);
			submitted = true;
			// The optimistic image can still reference the sent cache file until upload completes.
			reviewFile.current = null;
			if (editedUri) deleteCapture(original.uri);
			if (present.current) {
				present.current = false;
				onClose();
			}
		} catch (error) {
			if (present.current)
				setReviewError(
					error instanceof Error
						? error.message
						: "Couldn’t send this capture. Try again.",
				);
		} finally {
			if (!submitted && editedUri) deleteCapture(editedUri);
			if (!submitted && !present.current) deleteCapture(original.uri);
			sendInProgress.current = false;
			if (present.current) setSending(false);
		}
	};
	const elapsed =
		seconds === null
			? "Starting…"
			: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
	const top = Math.max(insets.top, 12) + 10;
	const bottom = Math.max(insets.bottom, 16) + 20;
	const shutterHint = recording
		? finishing
			? "Saving video…"
			: tapVideo
				? "Slide to zoom · Tap to finish"
				: "Slide to zoom · Release to finish"
		: taking
			? "Taking photo…"
			: ready
				? tapVideo
					? "Tap to record video"
					: zoom > 0
						? `Zoom ${Math.round(zoom * 100)}% · Pinch to adjust`
						: "Pinch to zoom · Double-tap to flip · Hold for video"
				: "Opening camera…";
	return (
		<Modal
			visible
			onRequestClose={preview ? retake : close}
			animationType="none"
			presentationStyle="fullScreen"
			transparent={false}
			hardwareAccelerated
			statusBarTranslucent
			navigationBarTranslucent
		>
			<StatusBar style="light" />
			<GestureHandlerRootView style={styles.screen}>
				<View
					collapsable={false}
					pointerEvents="none"
					style={styles.backdrop}
				/>
				{preview ? (
					<SafeAreaProvider style={styles.screen}>
						<CameraReview
							preview={preview}
							stickersAvailable={canRenderCameraStickers}
							muteAvailable={canMuteCameraVideo}
							sending={sending}
							error={reviewError}
							onRetake={retake}
							onSend={sendCapture}
						/>
						{stickerJob && <CameraStickerExport job={stickerJob} />}
					</SafeAreaProvider>
				) : (
					<>
						{permission?.granted && live && (
							<GestureDetector gesture={cameraGestures}>
								<View
									collapsable={false}
									style={styles.previewContainer}
									onLayout={({
										nativeEvent: {
											layout: { width, height },
										},
									}) => setPreviewBounds({ width, height })}
								>
									<View style={isAndroid ? framing : styles.preview}>
										{(!isAndroid || framing.width > 0) && (
											<Viewfinder
												// No key={facing} here on purpose: expo-camera
												// switches lenses in place via the facing prop
												// (the native view re-binds the camera when the
												// prop changes). Forcing a remount with a key
												// destroys the native view while its CameraX
												// session is still tearing down, and the new
												// session can stall without ever firing
												// onCameraReady — the front camera then sticks
												// on "Opening camera..." forever.
												ref={camera}
												facing={facing}
												control={control}
												initialZoom={zoom}
												mode={
													videoMode
														? "video"
														: unifiedCamera
															? "hybrid"
															: "picture"
												}
												mirror={facing === "front"}
												mute={!soundOn}
												animateShutter={false}
												enableTorch={torch && facing === "back"}
												ratio={isAndroid ? "16:9" : undefined}
												videoQuality="1080p"
												videoBitrate={8_000_000}
												videoStabilizationMode={isAndroid ? "off" : "auto"}
												onCameraReady={cameraReady}
												onMountError={() => {
													unifiedReady.current = false;
													setReady(false);
													if (capture.current)
														resetVideo(
															"Camera unavailable. Close it and try again.",
														);
													else
														setMessage(
															"Camera unavailable. Close it and try again.",
														);
												}}
												onRecordingProgress={({ duration }) => {
													const current = capture.current;
													if (!current?.started || current.stopped) return;
													current.durationMs = Math.round(duration * 1000);
													setSeconds(Math.floor(duration));
													if (current.released && current.durationMs > 0)
														stop(current);
												}}
												style={styles.preview}
											/>
										)}
									</View>
								</View>
							</GestureDetector>
						)}
						<View pointerEvents="box-none" style={styles.overlay}>
							<View pointerEvents="box-none" style={[styles.toolbar, { top }]}>
								<Control icon="close" label="Close camera" onPress={close} />
								{permission?.granted && (
									<View style={styles.tools}>
										{facing === "back" && (
											<Control
												icon={torch ? "flash" : "flash-off-outline"}
												label={torch ? "Turn light off" : "Turn light on"}
												selected={torch}
												disabled={!ready || taking}
												onPress={() => {
													haptics.tap();
													setTorch((value) => !value);
												}}
											/>
										)}
										<Control
											icon={soundOn ? "mic-outline" : "mic-off-outline"}
											label={
												soundOn ? "Mute video sound" : "Enable video sound"
											}
											disabled={!ready || taking}
											onPress={() => void toggleSound()}
										/>
									</View>
								)}
							</View>
							{recording && (
								<View
									pointerEvents="none"
									style={[styles.recordingHeader, { top: top + 58 }]}
								>
									<View style={styles.timer}>
										<View style={styles.recordingDot} />
										<Text variant="label" style={styles.time}>
											{elapsed}
										</Text>
									</View>
								</View>
							)}
							{permission && !permission.granted && (
								<View pointerEvents="box-none" style={styles.permissionArea}>
									<View style={styles.permissionCard}>
										<Ionicons name="camera-outline" size={30} color={white} />
										<Text variant="title" style={styles.centeredText}>
											Camera access
										</Text>
										<Text variant="caption" style={styles.centeredText}>
											Allow camera access to take a photo or record a video in
											Wave.
										</Text>
										<Pressable
											accessibilityRole="button"
											onPress={() =>
												void (
													permission.canAskAgain
														? requestCamera()
														: Linking.openSettings()
												).catch(() =>
													setMessage("Couldn’t open camera permissions."),
												)
											}
											style={styles.permissionButton}
										>
											<Text variant="label" style={styles.darkText}>
												{permission.canAskAgain
													? "Allow camera"
													: "Open Settings"}
											</Text>
										</Pressable>
									</View>
								</View>
							)}
							<View
								pointerEvents="box-none"
								style={[styles.footer, { bottom }]}
							>
								{permission?.granted !== false && (
									<Shutter
										tapVideo={tapVideo}
										ready={ready}
										taking={taking}
										recording={recording}
										onPhoto={() => void snap()}
										onHold={armVideo}
										onRelease={() => {
											setZoom(zoomRef.current);
											release();
										}}
										onTouchStart={(y) => {
											shutterStart.current = { y, zoom: zoomRef.current };
										}}
										onZoomDrag={(y) => {
											if (!capture.current || capture.current.released) return;
											const start = shutterStart.current;
											changeZoom(start.zoom + (start.y - y) / 320);
										}}
									/>
								)}
								{permission?.granted && (
									<>
										<View style={{ position: "absolute", left: 0, top: 26 }}>
											<Control
												icon={tapVideo ? "camera-outline" : "videocam-outline"}
												label={tapVideo ? "Switch to photo" : "Switch to video"}
												disabled={!ready || taking}
												onPress={() => {
													const next = !tapVideo;
													setTapVideo(next);
													tapVideoRef.current = next;
													haptics.tap();
													setMessage("");
													// Prepare video before the shutter tap on single-output lenses.
													if (!isIOS && !unifiedReady.current) {
														setReady(false);
														setVideoMode(next);
													}
												}}
											/>
										</View>
										<View style={styles.cameraSwitch}>
											<Control
												icon="camera-reverse-outline"
												label="Flip camera"
												disabled={!ready || taking}
												onPress={flipCamera}
											/>
										</View>
									</>
								)}
								{(message || permission?.granted !== false) && (
									<View pointerEvents="none" style={styles.footerLabel}>
										{!ready && !taking && !message && (
											<ActivityIndicator size="small" color={white} />
										)}
										<Text
											variant="caption"
											style={styles.centeredText}
											accessibilityLiveRegion={message ? "polite" : "none"}
										>
											{message || shutterHint}
										</Text>
									</View>
								)}
							</View>
						</View>
					</>
				)}
			</GestureHandlerRootView>
		</Modal>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: "#08090C" },
	backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "#08090C" },
	preview: StyleSheet.absoluteFill,
	previewContainer: {
		...StyleSheet.absoluteFill,
		alignItems: "center",
		justifyContent: "center",
	},
	overlay: { ...StyleSheet.absoluteFill, zIndex: 1 },
	toolbar: {
		position: "absolute",
		left: 16,
		right: 16,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
	},
	tools: { flexDirection: "row", gap: 8 },
	control: {
		width: 44,
		height: 44,
		borderRadius: 22,
		borderWidth: 1,
		borderColor: "#FFFFFF40",
		backgroundColor: glass,
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
	},
	controlSelected: { backgroundColor: white, borderColor: white },
	recordingHeader: {
		position: "absolute",
		left: 0,
		right: 0,
		alignItems: "center",
	},
	timer: {
		flexDirection: "row",
		alignItems: "center",
		gap: 7,
		backgroundColor: glass,
		borderColor: "#FFFFFF33",
		borderWidth: 1,
		borderRadius: 20,
		paddingHorizontal: 12,
		paddingVertical: 6,
	},
	recordingDot: {
		width: 8,
		height: 8,
		borderRadius: 4,
		backgroundColor: recordingRed,
	},
	time: { color: white, fontVariant: ["tabular-nums"] },
	permissionArea: {
		...StyleSheet.absoluteFill,
		justifyContent: "center",
		paddingHorizontal: 26,
	},
	permissionCard: {
		alignItems: "center",
		gap: 12,
		padding: 20,
		borderRadius: 22,
		backgroundColor: glass,
	},
	permissionButton: {
		backgroundColor: white,
		borderRadius: 24,
		paddingVertical: 12,
		paddingHorizontal: 20,
	},
	footer: { position: "absolute", left: 16, right: 16, alignItems: "center" },
	cameraSwitch: { position: "absolute", top: 26, right: 0 },
	shutterTouch: {
		width: 96,
		height: 96,
		alignItems: "center",
		justifyContent: "center",
	},
	shutterRing: {
		width: 84,
		height: 84,
		borderRadius: 42,
		borderWidth: 3,
		borderColor: white,
		backgroundColor: glass,
		alignItems: "center",
		justifyContent: "center",
	},
	shutterWaiting: { opacity: 0.75 },
	shutterDisc: {
		width: 62,
		height: 62,
		borderRadius: 31,
		backgroundColor: white,
	},
	footerLabel: {
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		maxWidth: "100%",
		marginTop: 4,
		borderRadius: 16,
		backgroundColor: glass,
		paddingHorizontal: 11,
		paddingVertical: 5,
	},
	centeredText: { color: white, textAlign: "center", flexShrink: 1 },
	darkText: { color: "#151820" },
});
