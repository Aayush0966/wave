import { type DrawingStroke, drawingSize } from "@wave/db/schemas/chat-play";
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { memo, useRef, useState } from "react";
import { type GestureResponderEvent, Pressable, View } from "react-native";
import Svg, { Circle, Polyline, Rect } from "react-native-svg";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { haptics } from "@/lib/haptics";
import { sendSubmission } from "@/lib/message-outbox";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

type Stroke = { color: string; width: number; points: [number, number][] };

const inks = [
	{ name: "Ink", color: "#231C30" },
	{ name: "Rose", color: "#E0457B" },
	{ name: "Red", color: "#D93A2B" },
	{ name: "Amber", color: "#F0A020" },
	{ name: "Green", color: "#1E9C72" },
	{ name: "Blue", color: "#3C6BE0" },
	{ name: "Violet", color: "#7B4BD8" },
	{ name: "Eraser", color: "#FFF8ED" },
] as const;
const brushes = [
	{ name: "Thin", width: 8 },
	{ name: "Medium", width: 16 },
	{ name: "Thick", width: 32 },
] as const;
const paper = "#FFF8ED";
const paperRatio = 1.25;
const exportWidth = 1000;

const Ink = memo(function Ink({ stroke }: { stroke: Stroke }) {
	const dot = stroke.points[0];
	if (!dot) return null;
	return stroke.points.length === 1 ? (
		<Circle cx={dot[0]} cy={dot[1]} r={stroke.width / 2} fill={stroke.color} />
	) : (
		<Polyline
			points={stroke.points.map(([x, y]) => `${x},${y}`).join(" ")}
			fill="none"
			stroke={stroke.color}
			strokeWidth={stroke.width}
			strokeLinecap="round"
			strokeLinejoin="round"
		/>
	);
});

/** Committed strokes only re-render when the list changes, not on every finger move. */
const Strokes = memo(function Strokes({ strokes }: { strokes: Stroke[] }) {
	return (
		<>
			{strokes.map((stroke, index) => (
				<Ink key={index} stroke={stroke} />
			))}
		</>
	);
});

/** A quick sketch pad: draw, then send the picture to the chat as a normal photo. */
export function DrawingPad({
	chatId,
	senderId,
	onClose,
}: {
	chatId: string;
	senderId: string;
	onClose: () => void;
}) {
	const { colors } = useTheme();
	const [color, setColor] = useState<string>(inks[0].color);
	const [width, setWidth] = useState<number>(brushes[1].width);
	const [strokes, setStrokes] = useState<Stroke[]>([]);
	const [draft, setDraft] = useState<Stroke | null>(null);
	const [sending, setSending] = useState(false);
	const active = useRef<Stroke | null>(null);
	const size = useRef({ width: 1, height: 1 });
	const svg = useRef<Svg>(null);
	const height = Math.round(drawingSize / paperRatio);
	const point = (event: GestureResponderEvent): [number, number] => {
		const { locationX, locationY } = event.nativeEvent;
		const fit = (offset: number, extent: number, max: number) =>
			Math.round(Math.min(1, Math.max(0, offset / extent)) * max);
		return [
			fit(locationX, size.current.width, drawingSize),
			fit(locationY, size.current.height, height),
		];
	};
	const finish = () => {
		const stroke = active.current;
		if (stroke) setStrokes((current) => [...current, stroke]);
		active.current = null;
		setDraft(null);
	};
	const send = () => {
		const canvas = svg.current;
		if (!canvas || !strokes.length || sending) return;
		setSending(true);
		canvas.toDataURL(
			(base64) => {
				void (async () => {
					const file = new File(Paths.cache, `drawing-${randomUUID()}.png`);
					try {
						file.write(base64, { encoding: "base64" });
						await sendSubmission({
							id: randomUUID(),
							chatId,
							senderId,
							text: "",
							file: {
								uri: file.uri,
								name: "Drawing.png",
								type: "image/png",
								kind: "image",
								size: file.size,
							},
							reply: null,
						});
						haptics.send();
						onClose();
					} catch {
						toast.error("Couldn’t send your drawing. Try again.");
						setSending(false);
					} finally {
						// The outbox keeps its own copy of the attachment.
						try {
							if (file.exists) file.delete();
						} catch {}
					}
				})();
			},
			{ width: exportWidth, height: Math.round(exportWidth / paperRatio) },
		);
	};

	return (
		<View className="gap-2 rounded-t-2xl border-border border-t bg-surface px-4 pb-2">
			<View className="min-h-11 flex-row items-center justify-between">
				<Text variant="heading">Draw</Text>
				<IconButton icon="close" label="Close drawing" onPress={onClose} />
			</View>
			<View
				accessibilityLabel="Drawing canvas"
				className="overflow-hidden rounded-2xl"
				style={{
					backgroundColor: paper,
					width: "100%",
					maxWidth: 360,
					alignSelf: "center",
					aspectRatio: paperRatio,
				}}
				onLayout={({ nativeEvent }) => {
					size.current = nativeEvent.layout;
				}}
				onStartShouldSetResponder={() => !sending}
				onResponderGrant={(event) => {
					active.current = { color, width, points: [point(event)] };
					setDraft(active.current);
				}}
				onResponderMove={(event) => {
					const stroke = active.current;
					const last = stroke?.points.at(-1);
					if (!stroke || !last) return;
					const next = point(event);
					if (Math.hypot(next[0] - last[0], next[1] - last[1]) < 4) return;
					active.current = { ...stroke, points: [...stroke.points, next] };
					setDraft(active.current);
				}}
				onResponderRelease={finish}
				onResponderTerminate={finish}
				onResponderTerminationRequest={() => false}
			>
				<View pointerEvents="none" className="absolute inset-0">
					<Svg
						ref={svg}
						width="100%"
						height="100%"
						viewBox={`0 0 ${drawingSize} ${height}`}
					>
						<Rect
							x={0}
							y={0}
							width={drawingSize}
							height={height}
							fill={paper}
						/>
						<Strokes strokes={strokes} />
						{draft && <Ink stroke={draft} />}
					</Svg>
				</View>
			</View>
			<View className="flex-row flex-wrap items-center justify-center">
				{inks.map((ink) => (
					<Pressable
						key={ink.color}
						accessibilityRole="radio"
						accessibilityLabel={ink.name}
						accessibilityState={{ selected: color === ink.color }}
						onPress={() => setColor(ink.color)}
						className="h-10 w-10 items-center justify-center rounded-full"
						style={{
							borderWidth: 2,
							borderColor: color === ink.color ? colors.accent : "transparent",
						}}
					>
						<View
							className="h-6 w-6 rounded-full"
							style={{
								backgroundColor: ink.color,
								borderWidth: ink.color === paper ? 1 : 0,
								borderColor: colors.border,
							}}
						/>
					</Pressable>
				))}
			</View>
			<View className="flex-row items-center gap-1">
				{brushes.map((brush) => (
					<Pressable
						key={brush.name}
						accessibilityRole="radio"
						accessibilityLabel={`${brush.name} brush`}
						accessibilityState={{ selected: width === brush.width }}
						onPress={() => setWidth(brush.width)}
						className="h-10 w-10 items-center justify-center rounded-full"
						style={{
							backgroundColor:
								width === brush.width ? colors.accentSoft : "transparent",
						}}
					>
						<View
							className="rounded-full"
							style={{
								width: 4 + brush.width / 2,
								height: 4 + brush.width / 2,
								backgroundColor: colors.foreground,
							}}
						/>
					</Pressable>
				))}
				<View className="flex-1" />
				<IconButton
					icon="arrow-undo-outline"
					label="Undo last stroke"
					disabled={!strokes.length || sending}
					onPress={() => setStrokes((current) => current.slice(0, -1))}
				/>
				<IconButton
					icon="trash-outline"
					label="Clear drawing"
					disabled={!strokes.length || sending}
					onPress={() => setStrokes([])}
				/>
			</View>
			<Button
				label="Send drawing"
				disabled={!strokes.length || !!draft}
				pending={sending}
				onPress={send}
			/>
		</View>
	);
}

/** Older Guess the Drawing messages still show their picture. */
export function DrawingCard({
	chatId,
	messageId,
}: {
	chatId: string;
	messageId: string;
}) {
	const { data } = trpc.play.drawing.useQuery(
		{ chatId, messageId },
		{
			retry: false,
			staleTime: Number.POSITIVE_INFINITY,
			meta: { showErrorToast: false },
		},
	);
	return (
		<View className="p-1" style={{ width: 232 }}>
			<View
				accessibilityLabel="Drawing"
				className="overflow-hidden rounded-2xl"
				style={{ backgroundColor: paper, width: "100%", aspectRatio: 1.6 }}
			>
				{data && (
					<View pointerEvents="none" className="absolute inset-0">
						<Svg
							width="100%"
							height="100%"
							viewBox={`0 0 ${drawingSize} ${drawingSize}`}
							preserveAspectRatio="none"
						>
							{data.strokes.map((stroke: DrawingStroke, index: number) => (
								<Ink key={index} stroke={{ ...stroke, width: 14 }} />
							))}
						</Svg>
					</View>
				)}
			</View>
		</View>
	);
}
