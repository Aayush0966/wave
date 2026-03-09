import Ionicons from "@expo/vector-icons/Ionicons";
import {
	STICKER_CANVAS,
	STICKER_SHAPE_PATHS,
} from "@wave/db/schemas/sticker-shapes";
import {
	STICKER_SHAPES,
	type StickerShape,
} from "@wave/db/schemas/together.schemas";
import { useState } from "react";
import { View } from "react-native";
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
import { haptics } from "@/lib/haptics";
import {
	createSticker,
	type LibrarySticker,
	pickStickerPhoto,
	type StickerSource,
} from "@/lib/stickers";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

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
	const [shape, setShape] = useState<StickerShape>("heart");
	const [creating, setCreating] = useState(false);

	const choose = async () => {
		try {
			const picked = await pickStickerPhoto();
			if (!picked) return;
			if ("error" in picked) {
				toast.error(picked.error);
				return;
			}
			setSource(picked);
		} catch {
			toast.error("Could not open the photo library.");
		}
	};
	const create = async () => {
		if (!source || creating) return;
		setCreating(true);
		try {
			const sticker = await createSticker(source, shape);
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

	return (
		<Sheet
			visible={visible}
			onClose={creating ? () => {} : onClose}
			onClosed={() => {
				setSource(null);
				setShape("heart");
			}}
			title="New sticker"
		>
			<View className="items-center gap-4 pb-2">
				{source ? (
					<Animated.View
						key={shape}
						entering={ZoomIn.duration(220).easing(Easing.out(Easing.back(1.6)))}
					>
						<StickerPreview uri={source.uri} shape={shape} size={220} />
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
							A face or a pet works best. You can crop it next.
						</Text>
					</PressableScale>
				)}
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
								accessibilityState={{ selected }}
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
							pendingLabel="Cutting…"
							pending={creating}
							onPress={() => void (source ? create() : choose())}
						/>
					</View>
				</View>
			</View>
		</Sheet>
	);
}
