import {
	type DrawingStroke,
	drawingGuessLimit,
	drawingInk,
	drawingPointLimit,
	drawingSize,
	drawingStrokeLimit,
} from "@wave/db/schemas/chat-play";
import { useChatStore } from "@wave/state";
import { memo, useRef, useState } from "react";
import {
	type GestureResponderEvent,
	Keyboard,
	Pressable,
	TextInput,
	View,
} from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { deserializeMessage } from "@/lib/deserialize-message";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

const inkNames = ["Ink", "Rose", "Blue", "Green", "Amber"];
const paper = "#FFF8ED";
const paperRatio = 1.6;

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
				style={{
					backgroundColor: paper,
					width: "100%",
					maxWidth: 320,
					alignSelf: "center",
					aspectRatio: paperRatio,
				}}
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
	strokes,
	onGuess,
	onGiveUp,
}: {
	pending: boolean;
	strokes: DrawingStroke[];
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
			<View className="flex-row items-center gap-3">
				<DrawingPaper strokes={strokes} compact />
				<View className="min-w-0 flex-1 gap-2">
					<TextInput
						accessibilityLabel="Your guess"
						placeholder="Your guess"
						placeholderTextColor={colors.subtle}
						className="min-h-11 rounded-xl bg-raised px-3 text-foreground"
						maxLength={60}
						value={guess}
						onChangeText={setGuess}
						autoFocus
						returnKeyType="send"
						onSubmitEditing={submit}
					/>
					<Button
						label="Submit guess"
						compact
						pending={pending}
						disabled={!guess.trim()}
						onPress={submit}
					/>
				</View>
			</View>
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

export function DrawingCard({
	chatId,
	messageId,
	foreground,
	onGuess,
}: {
	chatId: string;
	messageId: string;
	foreground: string;
	onGuess?: () => void;
}) {
	const { data } = trpc.play.drawing.useQuery(
		{ chatId, messageId },
		{
			retry: false,
			meta: { showErrorToast: false },
		},
	);

	return (
		<View className="gap-2 px-3 pt-3" style={{ width: 224 }}>
			<Text variant="heading" style={{ color: foreground }}>
				Guess the Drawing
			</Text>
			{data && (
				<>
					<DrawingPaper strokes={data.strokes} />
					{data.phase === "finished" ? (
						<Text variant="caption" style={{ color: foreground }}>
							{data.solved ? "Solved" : "Answer"} · {data.prompt}
						</Text>
					) : data.isDrawer ? (
						<Text variant="caption" style={{ color: foreground }}>
							Waiting for their guess
						</Text>
					) : onGuess ? (
						<Button
							label="Guess drawing"
							compact
							variant="secondary"
							onPress={onGuess}
						/>
					) : null}
				</>
			)}
		</View>
	);
}

function DrawingPaper({
	strokes,
	compact = false,
}: {
	strokes: DrawingStroke[];
	compact?: boolean;
}) {
	return (
		<View
			accessibilityLabel="Drawing to guess"
			className="overflow-hidden rounded-xl"
			style={{
				backgroundColor: paper,
				width: compact ? 96 : "100%",
				aspectRatio: paperRatio,
			}}
		>
			<Board strokes={strokes} />
		</View>
	);
}

export function DrawingGamePanel({
	chatId,
	messageId,
	onClose,
}: {
	chatId: string;
	messageId?: string;
	onClose: () => void;
}) {
	const input = { chatId, messageId };
	const utils = trpc.useUtils();
	const drawing = trpc.play.drawing.useQuery(input, {
		refetchInterval: 5000,
		retry: false,
		meta: { showErrorToast: false },
	});
	const options = {
		onSettled: () => utils.play.drawing.invalidate({ chatId }),
		onError: (error: { message: string }) => toast.error(error.message),
	};
	const start = trpc.play.startDrawing.useMutation(options);
	const send = trpc.play.sendDrawing.useMutation({
		...options,
		onSuccess: (message) => {
			useChatStore.getState().addMessage(deserializeMessage(message));
			onClose();
		},
	});
	const guess = trpc.play.guess.useMutation(options);
	const end = trpc.play.endDrawing.useMutation(options);
	const round = drawing.data;
	const pending =
		start.isPending || send.isPending || guess.isPending || end.isPending;
	const finish = () => {
		Keyboard.dismiss();
		onClose();
	};

	return (
		<View className="gap-2 rounded-t-2xl border-border border-t bg-surface px-4 pb-2">
			<View className="min-h-11 flex-row items-center justify-between">
				<Text variant="heading">Guess the Drawing</Text>
				<IconButton icon="close" label="Close game" onPress={finish} />
			</View>
			{drawing.isPending ? (
				<Text tone="muted">Loading the game…</Text>
			) : drawing.isError ? (
				<Button
					label="Retry loading game"
					variant="secondary"
					onPress={() => void drawing.refetch()}
				/>
			) : !round && messageId ? (
				<Text variant="caption" tone="muted">
					This drawing is no longer available.
				</Text>
			) : !round || (round.phase === "finished" && !messageId) ? (
				<>
					<Text variant="caption" tone="muted">
						Draw a secret word and send it as a game in your chat.
					</Text>
					<Button
						label={round ? "Start next round" : "Start drawing"}
						compact
						pending={pending}
						onPress={() => start.mutate({ chatId, previousRoundId: round?.id })}
					/>
				</>
			) : round.phase === "drawing" && round.isDrawer ? (
				<>
					<Text variant="heading" tone="accent">
						Draw {round.prompt}
					</Text>
					<Draw
						key={round.id}
						pending={pending}
						onSend={(strokes) =>
							send.mutate({ chatId, roundId: round.id, strokes })
						}
						onCancel={() => end.mutate({ chatId, roundId: round.id })}
					/>
				</>
			) : round.phase === "guessing" && !round.isDrawer ? (
				<>
					<Text variant="caption" tone="muted">
						{drawingGuessLimit - round.guesses.length} guesses left
						{round.guesses.length > 0
							? ` · Last guess: ${round.guesses.at(-1)}`
							: ""}
					</Text>
					<Guess
						key={round.id}
						pending={pending}
						strokes={round.strokes}
						onGuess={(value) =>
							guess.mutateAsync({ chatId, roundId: round.id, guess: value })
						}
						onGiveUp={() => end.mutate({ chatId, roundId: round.id })}
					/>
				</>
			) : round.phase === "finished" ? (
				<Text variant="label" tone="accent">
					{round.solved ? "You got it!" : "The answer was"} · {round.prompt}
				</Text>
			) : (
				<Text variant="caption" tone="muted">
					{round.phase === "drawing"
						? "Your partner is drawing."
						: "Your drawing is in the chat. Waiting for their guess."}
				</Text>
			)}
		</View>
	);
}
