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
	const [result, setResult] = useState<{
		source: StickerSource;
		attempt: number;
		uri: string | null;
	} | null>(null);
	// Don't reuse a cutout if the photo changes during processing or a retry.
	const cutout =
		result?.source === source && result?.attempt === attempt ? result : null;
	useEffect(() => {
		if (!visible || !source || !supportsCutout || !cameraEditor?.cutoutSticker)
			return;
		let active = true;
		let temporary: string | undefined;
		void cameraEditor
			.cutoutSticker(source.uri)
			.then((uri) => {
				if (!active) {
					deleteCapture(uri);
					return;
				}
				temporary = uri;
				setResult({ source, attempt, uri });
			})
			.catch(() => {
				if (active) setResult({ source, attempt, uri: null });
			});
		return () => {
			active = false;
			if (temporary) deleteCapture(temporary);
		};
	}, [visible, source, attempt]);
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
				? cutout?.uri
					? { uri: cutout.uri, type: "image/png" }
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
								{cutout?.uri ? (
									<Image
										source={{ uri: cutout.uri }}
										resizeMode="contain"
										accessibilityLabel="Sticker preview without its background"
										style={{ width: "100%", height: "100%" }}
									/>
								) : cutout ? (
									<>
										<Text variant="caption" className="text-center">
											{Platform.OS === "android"
												? "Couldn’t make the cutout. On first use, connect to the internet for the Play services model and retry. Or choose a shape below."
												: "Couldn’t separate the subject. Try a clearer photo or choose a shape below."}
										</Text>
										<Button
											label="Retry cutout"
											compact
											variant="secondary"
											onPress={() => setAttempt((count) => count + 1)}
										/>
									</>
								) : (
									<>
										<ActivityIndicator color={colors.accent} />
										<Text variant="caption" className="text-center">
											Removing the background on your device…
										</Text>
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
								? "Choose a clear subject. Its background will be removed on your device."
								: "Pick a photo, then choose its sticker shape."}
						</Text>
					</PressableScale>
				)}
				{source &&
					(supportsCutout ? (
						<Button
							variant={shape === "cutout" ? "primary" : "secondary"}
							compact
							label={
								shape === "cutout"
									? "Subject cutout selected"
									: "Use subject cutout"
							}
							disabled={creating}
							onPress={() => setShape("cutout")}
						/>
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
							disabled={!!source && shape === "cutout" && !cutout?.uri}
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
