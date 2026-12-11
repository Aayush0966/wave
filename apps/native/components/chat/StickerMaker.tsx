import Ionicons from "@expo/vector-icons/Ionicons";
import {
	STICKER_CANVAS,
	STICKER_SHAPE_PATHS,
} from "@wave/db/schemas/sticker-shapes";
import {
	STICKER_SHAPES,
	type StickerShape,
} from "@wave/db/schemas/together.schemas";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Platform, View } from "react-native";
import Animated, { Easing, ZoomIn } from "react-native-reanimated";
import Svg, {
	ClipPath,
	Defs,
	G,
	Path,
	Image as SvgImage,
} from "react-native-svg";
import { Button } from "@/components/ui/Button";
import { PressableScale } from "@/components/ui/PressableScale";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { cameraEditor, deleteCapture } from "@/lib/camera-editing";
import { haptics } from "@/lib/haptics";
import {
	runStickerCutout,
	type StickerCutoutResult,
	type StickerModelState,
	waitForStickerModel,
} from "@/lib/sticker-cutout-model";
import {
	createSticker,
	isStickerPhotoType,
	type LibrarySticker,
	pickWebStickerPhoto,
	type StickerSource,
} from "@/lib/stickers";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import ChatGallery from "./ChatGallery";

const supportsCutout =
	typeof cameraEditor?.cutoutSticker === "function" &&
	(Platform.OS !== "ios" ||
		Number.parseInt(String(Platform.Version), 10) >= 17);
type StickerMode = StickerShape | "cutout";
type GalleryStage = "closed" | "opening" | "open" | "closing";
const defaultMode: StickerMode = supportsCutout ? "cutout" : "heart";
const modelSetupAvailable =
	Platform.OS === "android" &&
	typeof cameraEditor?.prepareStickerCutout === "function";

function modelMessage(model: StickerModelState): string | undefined {
	switch (model) {
		case "checking":
			return "Checking the on-device cutout model…";
		case "installing":
			return "Downloading the cutout model. Photos are processed on this device.";
		case "updating_services":
			return "Waiting for Google Play services to finish updating…";
		case "needs_services":
			return "Install, enable or update Google Play services to use cutouts. You can also choose a shape below.";
		case "unsupported":
			return "Automatic cutout isn’t supported on this device. Choose a shape below.";
		case "setup_failed":
			return "Couldn’t set up the cutout model. Check your connection and try again, or choose a shape below.";
		case "setup_timeout":
			return "The cutout model isn’t ready yet. Stay online and try again in a moment, or choose a shape below.";
		case "ready":
			return undefined;
	}
}

const cutoutErrors: Record<
	Extract<StickerCutoutResult, { uri: null }>["error"],
	string
> = {
	no_subject:
		"No clear subject found. Try a photo with one distinct person, pet, or object, or choose a shape below.",
	unreadable: "Couldn’t open this photo. Choose another photo.",
	unsupported:
		"Automatic cutout isn’t supported on this device. Choose a shape below.",
	model_timeout:
		"The cutout model is still starting. Try again in a moment, or choose a shape below.",
	failed:
		"Couldn’t cut out this photo. Try a clearer photo or choose a shape below.",
};

const SHAPE_LABELS: Record<StickerShape, string> = {
	heart: "Heart",
	circle: "Circle",
	star: "Star",
	squircle: "Rounded",
	full: "Square",
};
const ORDER: StickerShape[] = ["heart", "circle", "star", "squircle", "full"];

/** The same cut the server makes, drawn live so you see the sticker before it exists. */
function StickerPreview({
	uri,
	shape,
	size,
}: {
	uri: string;
	shape: StickerShape;
	size: number;
}) {
	const path = STICKER_SHAPE_PATHS[shape];
	const inset = STICKER_CANVAS * 0.05;
	return (
		<Svg
			width={size}
			height={size}
			viewBox={`0 0 ${STICKER_CANVAS} ${STICKER_CANVAS}`}
		>
			<Defs>
				<ClipPath id="cut">
					<Path d={path} />
				</ClipPath>
			</Defs>
			<G transform={`translate(${inset} ${inset}) scale(0.9)`}>
				<Path
					d={path}
					transform="translate(0 7)"
					fill="rgba(0,0,0,0.18)"
					stroke="rgba(0,0,0,0.18)"
					strokeWidth={22}
					strokeLinejoin="round"
				/>
				<Path
					d={path}
					fill="#FFFFFF"
					stroke="#FFFFFF"
					strokeWidth={22}
					strokeLinejoin="round"
				/>
				<SvgImage
					href={{ uri }}
					width={STICKER_CANVAS}
					height={STICKER_CANVAS}
					preserveAspectRatio="xMidYMid slice"
					clipPath="url(#cut)"
				/>
			</G>
		</Svg>
	);
}

function ShapeIcon({ shape, color }: { shape: StickerShape; color: string }) {
	return (
		<Svg width={22} height={22} viewBox="0 0 512 512">
			<Path d={STICKER_SHAPE_PATHS[shape]} fill={color} />
		</Svg>
	);
}

/** Turn any photo into a die-cut sticker for your library. */
export default function StickerMaker({
	visible,
	onClose,
	onCreated,
}: {
	visible: boolean;
	onClose: () => void;
	onCreated?: (sticker: LibrarySticker) => void;
}) {
	const { colors } = useTheme();
	const utils = trpc.useUtils();
	const [source, setSource] = useState<StickerSource | null>(null);
	const [gallery, setGallery] = useState<GalleryStage>("closed");
	const sourceCache = source?.cacheUri;
	useEffect(
		() => () => {
			// Only remove Wave's cached copy, never an original from the library.
			if (sourceCache) deleteCapture(sourceCache);
		},
		[sourceCache],
	);
	const [shape, setShape] = useState<StickerMode>(defaultMode);
	const [attempt, setAttempt] = useState(0);
	const [modelAttempt, setModelAttempt] = useState(0);
	const [modelResult, setModel] = useState<{
		attempt: number;
		value: StickerModelState;
	} | null>(null);
	const model = modelSetupAvailable
		? modelResult?.attempt === modelAttempt
			? modelResult.value
			: "checking"
		: "ready";
	const [result, setResult] = useState<{
		source: StickerSource;
		attempt: number;
		value: StickerCutoutResult | "starting_model";
	} | null>(null);
	const cutout =
		result?.source === source && result?.attempt === attempt
			? result.value
			: null;
	const cutoutUri = cutout && cutout !== "starting_model" ? cutout.uri : null;

	// Prewarm as soon as the sticker editor opens, not while the main app is idle.
	useEffect(() => {
		const editor = cameraEditor;
		if (!visible || !modelSetupAvailable || !editor?.prepareStickerCutout)
			return;
		const probe = editor.prepareStickerCutout.bind(editor);
		const controller = new AbortController();
		const publish = (value: StickerModelState) => {
			if (!controller.signal.aborted)
				setModel({ attempt: modelAttempt, value });
		};
		publish("checking");
		void waitForStickerModel(probe, controller.signal, publish).then(
			(state) => {
				if (state) publish(state);
			},
		);
		return () => controller.abort();
	}, [visible, modelAttempt]);

	useEffect(() => {
		const editor = cameraEditor;
		if (
			!visible ||
			!source ||
			!supportsCutout ||
			!editor?.cutoutSticker ||
			model !== "ready"
		)
			return;
		const segment = editor.cutoutSticker.bind(editor);
		const controller = new AbortController();
		let temporary: string | undefined;
		void runStickerCutout(
			() => segment(source.uri),
			controller.signal,
			deleteCapture,
			() => setResult({ source, attempt, value: "starting_model" }),
		).then((value) => {
			if (!value) return;
			if (controller.signal.aborted) {
				if (value.uri) deleteCapture(value.uri);
				return;
			}
			temporary = value.uri ?? undefined;
			setResult({ source, attempt, value });
		});
		return () => {
			controller.abort();
			if (temporary) deleteCapture(temporary);
		};
	}, [visible, source, attempt, model]);
	const [creating, setCreating] = useState(false);

	const selectPhoto = (picked: StickerSource) => {
		setResult(null);
		setShape(defaultMode);
		setSource(picked);
	};
	const reset = () => {
		setSource(null);
		setResult(null);
		setShape(defaultMode);
		setModel(null);
	};
	const choose = async () => {
		if (Platform.OS !== "web") {
			if (gallery === "closed") setGallery("opening");
			return;
		}
		try {
			const picked = await pickWebStickerPhoto();
			if (picked) selectPhoto(picked);
		} catch {
			toast.error("Could not open the photo library.");
		}
	};
	const create = async () => {
		if (!source || creating) return;
		const upload =
			shape === "cutout"
				? cutoutUri
					? { uri: cutoutUri, type: "image/png" }
					: null
				: source;
		if (!upload) return;
		setCreating(true);
		try {
			const sticker = await createSticker(upload, shape);
			haptics.send();
			void utils.sticker.list.invalidate();
			toast.success("Sticker added");
			onCreated?.(sticker);
			onClose();
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not make this sticker.",
			);
		} finally {
			setCreating(false);
		}
	};

	const modelBusy =
		model === "checking" ||
		model === "installing" ||
		model === "updating_services";
	const error =
		cutout && cutout !== "starting_model" && "error" in cutout
			? cutout.error
			: null;
	const canRetry =
		model === "ready"
			? error === "model_timeout" ||
				error === "no_subject" ||
				error === "failed"
			: !modelBusy && model !== "unsupported";
	const retry = () => {
		if (model === "ready") setAttempt((count) => count + 1);
		else setModelAttempt((count) => count + 1);
	};

	if (gallery === "open" || gallery === "closing") {
		return (
			<ChatGallery
				gifOnly={false}
				photoOnly
				visible={visible && gallery === "open"}
				onClose={() => setGallery("closing")}
				onClosed={() => {
					setGallery("closed");
					if (!visible) reset();
				}}
				onPick={(media, cacheUri) => {
					if (media.kind !== "image" || !isStickerPhotoType(media.type)) {
						if (cacheUri) deleteCapture(cacheUri);
						toast.error("Choose a JPEG, PNG or WebP photo.");
						return;
					}
					selectPhoto({ uri: media.uri, type: media.type, cacheUri });
					setGallery("closing");
				}}
			/>
		);
	}

	return (
		<Sheet
			visible={visible && gallery === "closed"}
			onClose={() => {
				if (!creating && gallery === "closed") onClose();
			}}
			onClosed={() => {
				// Hand off after the close animation so native modals never overlap.
				if (visible && gallery === "opening") setGallery("open");
				else {
					setGallery("closed");
					reset();
				}
			}}
			title="New sticker"
		>
			<View className="items-center gap-4 pb-2">
				{source ? (
					<Animated.View
						key={shape}
						entering={ZoomIn.duration(220).easing(Easing.out(Easing.back(1.6)))}
					>
						{shape === "cutout" ? (
							<View
								accessibilityLiveRegion="polite"
								style={{
									width: 220,
									height: 220,
									backgroundColor: colors.accentSoft,
									borderRadius: 20,
									alignItems: "center",
									justifyContent: "center",
									gap: 8,
									padding: 8,
								}}
							>
								{cutoutUri ? (
									<Image
										source={{ uri: cutoutUri }}
										resizeMode="contain"
										accessibilityLabel="Sticker preview without its background"
										style={{ width: "100%", height: "100%" }}
									/>
								) : (
									<>
										{(modelBusy || (model === "ready" && !error)) && (
											<ActivityIndicator color={colors.accent} />
										)}
										<Text variant="caption" className="text-center">
											{modelMessage(model) ??
												(error
													? cutoutErrors[error]
													: cutout === "starting_model"
														? "Starting the on-device cutout model…"
														: "Removing the background on your device…")}
										</Text>
										{canRetry && (
											<Button
												label="Retry cutout"
												compact
												variant="secondary"
												onPress={retry}
											/>
										)}
									</>
								)}
							</View>
						) : (
							<StickerPreview uri={source.uri} shape={shape} size={220} />
						)}
					</Animated.View>
				) : (
					<PressableScale
						accessibilityRole="button"
						accessibilityLabel="Choose a photo for the sticker"
						onPress={() => void choose()}
						style={{
							width: 220,
							height: 220,
							borderRadius: 36,
							borderWidth: 1.5,
							borderStyle: "dashed",
							borderColor: colors.border,
							alignItems: "center",
							justifyContent: "center",
							gap: 8,
						}}
					>
						<Ionicons name="images-outline" size={34} color={colors.muted} />
						<Text variant="label">Choose a photo</Text>
						<Text variant="caption" tone="muted" className="px-6 text-center">
							{supportsCutout
								? (modelMessage(model) ??
									"Choose a clear subject. Its background will be removed on your device.")
								: "Pick a photo, then choose its sticker shape."}
						</Text>
					</PressableScale>
				)}
				{source &&
					(supportsCutout ? (
						shape === "cutout" ? (
							cutoutUri && (
								<Button
									label="Retry cutout"
									compact
									variant="secondary"
									disabled={creating}
									onPress={retry}
								/>
							)
						) : (
							<Button
								variant="secondary"
								compact
								label="Use subject cutout"
								disabled={creating}
								onPress={() => setShape("cutout")}
							/>
						)
					) : (
						<Text variant="caption" tone="muted" className="text-center">
							Background removal needs a current Wave Android build with Google
							Play services, or iOS 17+. You can still use a shape.
						</Text>
					))}
				<View
					accessibilityRole="radiogroup"
					className="w-full flex-row justify-between gap-1"
				>
					{ORDER.filter((item) => STICKER_SHAPES.includes(item)).map((item) => {
						const selected = item === shape;
						return (
							<PressableScale
								key={item}
								accessibilityRole="radio"
								accessibilityLabel={SHAPE_LABELS[item]}
								accessibilityState={{ selected, disabled: creating }}
								disabled={creating}
								onPress={() => {
									haptics.tap();
									setShape(item);
								}}
								style={{
									flex: 1,
									minHeight: 58,
									borderRadius: 16,
									alignItems: "center",
									justifyContent: "center",
									gap: 4,
									borderWidth: 1,
									borderColor: selected ? colors.accent : colors.border,
									backgroundColor: selected ? colors.accentSoft : "transparent",
								}}
							>
								<ShapeIcon
									shape={item}
									color={selected ? colors.accentInk : colors.muted}
								/>
								<Text variant="meta" tone={selected ? "accent" : "muted"}>
									{SHAPE_LABELS[item]}
								</Text>
							</PressableScale>
						);
					})}
				</View>
				<View className="w-full flex-row gap-2">
					{source && (
						<View className="flex-1">
							<Button
								label="Change photo"
								variant="secondary"
								disabled={creating}
								onPress={() => void choose()}
							/>
						</View>
					)}
					<View className="flex-1">
						<Button
							label={source ? "Add sticker" : "Choose photo"}
							disabled={!!source && shape === "cutout" && !cutoutUri}
							pendingLabel="Saving…"
							pending={creating}
							onPress={() => void (source ? create() : choose())}
						/>
					</View>
				</View>
			</View>
		</Sheet>
	);
}
