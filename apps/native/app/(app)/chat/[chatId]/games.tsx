import Ionicons from "@expo/vector-icons/Ionicons";
import {
	type DrawingStroke,
	drawingGuessLimit,
	drawingInk,
	drawingPointLimit,
	drawingSize,
	drawingStrokeLimit,
} from "@wave/db/schemas/chat-play";
import { router, useLocalSearchParams } from "expo-router";
import { memo, useRef, useState } from "react";
import {
	type GestureResponderEvent,
	Pressable,
	ScrollView,
	TextInput,
	View,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Polyline } from "react-native-svg";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

const inkNames = ["Ink", "Rose", "Blue", "Green", "Amber"];
const paper = "#FFF8ED";

const Ink = memo(function Ink({ stroke }: { stroke: DrawingStroke }) {
	const dot = stroke.points[0];
	if (!dot) return null;
	return stroke.points.length === 1 ? (
		<Circle cx={dot[0]} cy={dot[1]} r={7} fill={stroke.color} />
	) : (
		<Polyline
			points={stroke.points.map(([x, y]) => `${x},${y}`).join(" ")}
			fill="none"
			stroke={stroke.color}
			strokeWidth={14}
			strokeLinecap="round"
			strokeLinejoin="round"
		/>
	);
});

function Board({
	strokes,
	draft,
}: {
	strokes: DrawingStroke[];
	draft?: DrawingStroke | null;
}) {
	return (
		<View pointerEvents="none" className="absolute inset-0">
			<Svg
				width="100%"
				height="100%"
				viewBox={`0 0 ${drawingSize} ${drawingSize}`}
				preserveAspectRatio="none"
			>
				{strokes.map((stroke, index) => (
					<Ink key={index} stroke={stroke} />
				))}
				{draft && <Ink stroke={draft} />}
			</Svg>
		</View>
	);
}

function Draw({
	pending,
	onSend,
	onCancel,
}: {
	pending: boolean;
	onSend: (strokes: DrawingStroke[]) => void;
	onCancel: () => void;
}) {
	const { colors } = useTheme();
	const [color, setColor] = useState<DrawingStroke["color"]>(drawingInk[0]);
	const [strokes, setStrokes] = useState<DrawingStroke[]>([]);
	const [draft, setDraft] = useState<DrawingStroke | null>(null);
	const active = useRef<DrawingStroke | null>(null);
	const size = useRef({ width: 1, height: 1 });
	const point = (event: GestureResponderEvent): [number, number] => {
		const { locationX, locationY } = event.nativeEvent;
		const fit = (offset: number, extent: number) =>
			Math.round(Math.min(1, Math.max(0, offset / extent)) * drawingSize);
		return [
			fit(locationX, size.current.width),
			fit(locationY, size.current.height),
		];
	};
	const finish = () => {
		if (active.current) {
			const stroke = active.current;
			setStrokes((current) => [...current, stroke]);
		}
		active.current = null;
		setDraft(null);
	};
	return (
		<View className="gap-3">
			<View
				accessibilityLabel="Drawing canvas"
				className="overflow-hidden rounded-2xl"
				style={{ backgroundColor: paper, height: 260 }}
				onLayout={({ nativeEvent }) => {
					size.current = nativeEvent.layout;
				}}
				onStartShouldSetResponder={() =>
					!pending && strokes.length < drawingStrokeLimit
				}
				onResponderGrant={(event) => {
					active.current = { color, points: [point(event)] };
					setDraft(active.current);
				}}
				onResponderMove={(event) => {
					const stroke = active.current;
					const last = stroke?.points.at(-1);
					if (!stroke || !last || stroke.points.length >= drawingPointLimit)
						return;
					const next = point(event);
					if (Math.hypot(next[0] - last[0], next[1] - last[1]) < 9) return;
					active.current = {
						color: stroke.color,
						points: [...stroke.points, next],
					};
					setDraft(active.current);
				}}
				onResponderRelease={finish}
				onResponderTerminate={finish}
				onResponderTerminationRequest={() => false}
			>
				<Board strokes={strokes} draft={draft} />
			</View>
			<View className="flex-row items-center gap-1">
				{drawingInk.map((ink, index) => (
					<Pressable
						key={ink}
						accessibilityRole="radio"
						accessibilityLabel={inkNames[index]}
						accessibilityState={{ selected: color === ink }}
						onPress={() => setColor(ink)}
						className="h-11 w-11 items-center justify-center rounded-full"
						style={{
							borderWidth: 2,
							borderColor: color === ink ? colors.accent : "transparent",
						}}
					>
						<View
							className="h-6 w-6 rounded-full"
							style={{ backgroundColor: ink }}
						/>
					</Pressable>
				))}
				<View className="flex-1" />
				<IconButton
					icon="arrow-undo-outline"
					label="Undo last stroke"
					disabled={!strokes.length || pending}
					onPress={() => setStrokes((current) => current.slice(0, -1))}
				/>
			</View>
			{strokes.length >= drawingStrokeLimit && (
				<Text variant="caption" tone="muted">
					Drawing is full. Undo a stroke to keep drawing.
				</Text>
			)}
			<Button
				label="Send drawing"
				disabled={!strokes.length || !!draft}
				pending={pending}
				onPress={() => onSend(strokes)}
			/>
			<Button
				label="Cancel round"
				compact
				variant="ghost"
				disabled={pending}
				onPress={onCancel}
			/>
		</View>
	);
}

function Guess({
	pending,
	onGuess,
	onGiveUp,
}: {
	pending: boolean;
	onGuess: (guess: string) => Promise<unknown>;
	onGiveUp: () => void;
}) {
	const [guess, setGuess] = useState("");
	const { colors } = useTheme();
	const submit = () => {
		if (!guess.trim() || pending) return;
		void onGuess(guess.trim()).then(
			() => setGuess(""),
			() => {},
		);
	};
	return (
		<View className="gap-2">
			<TextInput
				accessibilityLabel="Your guess"
				placeholder="What did they draw?"
				placeholderTextColor={colors.subtle}
				className="min-h-12 rounded-xl bg-raised px-3 text-foreground"
				maxLength={60}
				value={guess}
				onChangeText={setGuess}
				returnKeyType="send"
				onSubmitEditing={submit}
			/>
			<Button
				label="Submit guess"
				pending={pending}
				disabled={!guess.trim()}
				onPress={submit}
			/>
			<Button
				label="Reveal answer"
				variant="ghost"
				compact
				disabled={pending}
				onPress={onGiveUp}
			/>
		</View>
	);
}

export default function GamesScreen() {
	const { chatId } = useLocalSearchParams<{ chatId: string }>();
	const insets = useSafeAreaInsets();
	const input = { chatId };
	const utils = trpc.useUtils();
	const drawing = trpc.play.drawing.useQuery(input, {
		refetchInterval: 5000,
		retry: false,
		meta: { showErrorToast: false },
	});
	const refresh = () => utils.play.drawing.invalidate(input);
	const options = {
		onSettled: refresh,
		onError: (error: { message: string }) => toast.error(error.message),
	};
	const start = trpc.play.startDrawing.useMutation(options);
	const send = trpc.play.sendDrawing.useMutation(options);
	const guess = trpc.play.guess.useMutation(options);
	const end = trpc.play.endDrawing.useMutation(options);
	const round = drawing.data;
	const pending =
		start.isPending || send.isPending || guess.isPending || end.isPending;
	const close = () =>
		router.dismissTo({ pathname: "/chat/[chatId]", params: { chatId } });

	return (
		<KeyboardAvoidingView behavior="padding" className="flex-1 bg-background">
			<View
				style={{ paddingTop: insets.top }}
				className="flex-row items-center justify-between px-4 py-2"
			>
				<Text variant="title" accessibilityRole="header">
					Games
				</Text>
				<IconButton icon="close" label="Back to chat" onPress={close} />
			</View>
			<ScrollView
				keyboardShouldPersistTaps="handled"
				contentContainerStyle={{
					padding: 20,
					paddingBottom: insets.bottom + 20,
					gap: 16,
				}}
			>
				<View className="gap-1">
					<Text variant="display">Guess the Drawing</Text>
					{round?.phase === "drawing" && round.isDrawer ? (
						<Text variant="heading" tone="accent">
							Draw {round.prompt}
						</Text>
					) : round?.phase === "drawing" ? (
						<Text tone="muted">
							Your partner is drawing. Their picture will appear here when they
							send it.
						</Text>
					) : round?.phase === "finished" ? (
						<Text variant="heading" tone="accent">
							{round.solved
								? round.isDrawer
									? "They guessed it!"
									: "You got it!"
								: "Round over"}{" "}
							· {round.prompt}
						</Text>
					) : round?.phase === "guessing" ? (
						<Text variant="caption" tone="muted">
							{round.isDrawer
								? "Waiting for their guess"
								: `${drawingGuessLimit - round.guesses.length} guesses left`}
						</Text>
					) : (
						<Text tone="muted">
							One of you draws a secret word. The other gets six guesses, then
							you switch.
						</Text>
					)}
				</View>
				{drawing.isPending ? (
					<Text tone="muted">Loading the game…</Text>
				) : drawing.isError ? (
					<Button
						label="Retry loading game"
						variant="secondary"
						onPress={() => void drawing.refetch()}
					/>
				) : !round ? (
					<View className="items-start gap-4 rounded-2xl bg-raised p-4">
						<Ionicons name="brush-outline" size={30} color="#A93665" />
						<Button
							label="Start drawing"
							pending={pending}
							onPress={() => start.mutate(input)}
						/>
					</View>
				) : round.phase === "drawing" && round.isDrawer ? (
					<Draw
						key={round.id}
						pending={pending}
						onSend={(strokes) =>
							send.mutate({ chatId, roundId: round.id, strokes })
						}
						onCancel={() => end.mutate({ chatId, roundId: round.id })}
					/>
				) : (
					<>
						{round.strokes.length > 0 && (
							<View
								accessibilityLabel="Drawing to guess"
								className="overflow-hidden rounded-2xl"
								style={{ backgroundColor: paper, height: 260 }}
							>
								<Board strokes={round.strokes} />
							</View>
						)}
						{round.phase === "guessing" && !round.isDrawer && (
							<Guess
								key={round.id}
								pending={pending}
								onGuess={(value) =>
									guess.mutateAsync({ chatId, roundId: round.id, guess: value })
								}
								onGiveUp={() => end.mutate({ chatId, roundId: round.id })}
							/>
						)}
						{round.guesses.length > 0 && (
							<Text variant="caption" tone="muted">
								Guesses · {round.guesses.join(" · ")}
							</Text>
						)}
						{round.phase === "finished" && (
							<Button
								label="Switch turns"
								pending={pending}
								onPress={() =>
									start.mutate({ chatId, previousRoundId: round.id })
								}
							/>
						)}
					</>
				)}
			</ScrollView>
		</KeyboardAvoidingView>
	);
}
