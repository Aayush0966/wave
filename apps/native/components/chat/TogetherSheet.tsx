import { useQuery } from "@tanstack/react-query";
import { retainChatChannel } from "@wave/state";
import { Image as ExpoImage } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useEffect, useState } from "react";
import {
	Image,
	ScrollView,
	TextInput,
	useWindowDimensions,
	View,
} from "react-native";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { deleteCapture } from "@/lib/camera-editing";
import { refreshWidget, widget } from "@/lib/photo-widget";
import { pusherClient } from "@/lib/pusher-client";
import { queryClient } from "@/lib/query-client";
import { storage } from "@/lib/storage";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import ChatGallery from "./ChatGallery";

async function prepare(uri: string) {
	const source = await ExpoImage.loadAsync(uri, {
		maxWidth: 640,
		maxHeight: 640,
	});
	const context = ImageManipulator.manipulate(source);
	try {
		const image = await context.renderAsync();
		try {
			const saved = await image.saveAsync({
				format: SaveFormat.JPEG,
				compress: 0.76,
				base64: true,
			});
			deleteCapture(saved.uri);
			if (!saved.base64 || saved.base64.length > 600000)
				throw new Error("Choose a smaller photo.");
			return saved.base64;
		} finally {
			image.release();
		}
	} finally {
		context.release();
		source.release();
	}
}

function Answer({ name, value }: { name: string; value: string }) {
	return (
		<View className="gap-2 rounded-3xl bg-raised p-4">
			<Text variant="label" tone="accent">
				{name}
			</Text>
			{value.startsWith("text:") ? (
				<Text selectable>{value.slice(5)}</Text>
			) : (
				<Image
					accessibilityLabel={`${name}’s photo`}
					source={{ uri: value }}
					resizeMode="contain"
					className="h-60 w-full rounded-2xl"
				/>
			)}
		</View>
	);
}

type Props = {
	chatId: string;
	userId: string;
	name: string;
	mode: "together" | "widget";
	onClose: () => void;
};
const seenKey = (user: string, chat: string) => `together.seen.${user}.${chat}`;
export function TogetherBanner({
	userId,
	chatId,
	onOpen,
}: {
	chatId: string;
	onOpen: () => void;
	userId: string;
}) {
	const status = trpc.together.status.useQuery(
		{ chatId },
		{ meta: { showErrorToast: false } },
	);
	const key = seenKey(userId, chatId);
	const seen = useQuery({
		queryKey: [key],
		queryFn: () => storage.get(key),
		staleTime: Number.POSITIVE_INFINITY,
	});
	const { refetch } = status;
	useEffect(() => {
		const { channel, release } = retainChatChannel(pusherClient, chatId);
		const refresh = () => void refetch();
		channel.bind("together-updated", refresh);
		return () => {
			channel.unbind("together-updated", refresh);
			release();
		};
	}, [chatId, refetch]);
	const ready =
		status.data?.state === "open" &&
		!seen.isPending &&
		seen.data !== status.data.id;
	if (!ready && status.data?.state !== "invited") return null;
	return (
		<Button
			compact
			variant="secondary"
			label={
				ready ? "Open Together · Reveal answers" : "Open Together · Your turn"
			}
			onPress={onOpen}
		/>
	);
}

export default function TogetherSheet({
	chatId,
	userId,
	name,
	mode,
	onClose,
}: Props) {
	const { height } = useWindowDimensions();
	const home = mode === "widget";
	const { colors } = useTheme();
	const [gallery, setGallery] = useState(false);
	const [busy, setBusy] = useState(false);
	const [photo, setPhoto] = useState("");
	const [answer, setAnswer] = useState("");
	const [prompt, setPrompt] = useState("");
	const [next, setNext] = useState(false);
	const [hint, setHint] = useState("");
	const status = trpc.together.status.useQuery(
		{ chatId },
		{
			enabled: !home,
			refetchInterval: (query) =>
				query.state.data?.state === "waiting" ? 5000 : false,
		},
	);
	const round = status.data;
	// A cancelled or replaced invitation must never carry a draft into another question.
	useEffect(() => {
		if (!home && round?.id !== undefined) {
			setPhoto("");
			setAnswer("");
			setPrompt("");
			setNext(false);
		}
	}, [home, round?.id]);
	const open = round?.state === "open";
	const revealed = trpc.together.reveal.useQuery(
		{ chatId, id: round?.id ?? "" },
		{
			enabled: open && !next && !home,
			gcTime: 0,
			staleTime: Number.POSITIVE_INFINITY,
		},
	);
	useEffect(() => {
		if (!revealed.data || !round?.id || home) return;
		const key = seenKey(userId, chatId);
		queryClient.setQueryData([key], round.id);
		void storage.set(key, round.id);
	}, [revealed.data, round?.id, home, chatId, userId]);
	const settings = trpc.together.widget.useQuery(
		{ chatId },
		{ enabled: home, refetchInterval: 10000 },
	);
	const selected =
		settings.data?.enabled &&
		widget?.selection().chatId === chatId &&
		widget.selection().userId === userId;
	const bind = trpc.together.bind.useMutation();
	const send = trpc.together.sendPhoto.useMutation();
	const contribute = trpc.together.contribute.useMutation();
	const dismiss = trpc.together.dismiss.useMutation();
	const run = async (action: () => Promise<void>) => {
		if (busy) return;
		setBusy(true);
		setHint("");
		try {
			await action();
		} catch (error) {
			setHint(error instanceof Error ? error.message : "Please try again.");
		} finally {
			setBusy(false);
		}
	};
	const pin = async () => {
		if (!(await widget?.pin()))
			setHint(
				"Long-press your home screen, choose Widgets, then Wave → Our Widget.",
			);
	};
	const change = () =>
		run(async () => {
			if (!widget) return;
			if (selected || !settings.data?.enabled)
				await bind.mutateAsync({ chatId, enabled: !selected });
			await widget.select(selected ? null : userId, selected ? null : chatId);
			await settings.refetch();
			if (!selected) {
				await pin();
				await refreshWidget(userId);
			}
		});
	const submit = () =>
		run(async () => {
			if (home) {
				await send.mutateAsync({ chatId, photo });
				toast.success("Photo sent to Our Widget");
				onClose();
				return;
			}
			try {
				await contribute.mutateAsync({
					chatId,
					id: round?.id ?? null,
					prompt: round?.state === "invited" ? undefined : prompt.trim(),
					answer: photo ? { photo } : { text: answer.trim() },
				});
				setNext(false);
				setPhoto("");
				setAnswer("");
				setPrompt("");
			} finally {
				await status.refetch();
			}
		});
	const editor = (
		<>
			{photo ? (
				<>
					<Image
						accessibilityLabel="Selected photo"
						source={{ uri: `data:image/jpeg;base64,${photo}` }}
						resizeMode="contain"
						className="h-52 w-full rounded-2xl"
					/>
					<Button
						compact
						label="Remove photo"
						variant="ghost"
						onPress={() => setPhoto("")}
					/>
				</>
			) : (
				<>
					{!home && (
						<TextInput
							multiline
							maxLength={1000}
							placeholder="Your private answer"
							placeholderTextColor={colors.muted}
							style={{ color: colors.foreground }}
							className="min-h-24 rounded-2xl bg-raised p-4"
							value={answer}
							onChangeText={setAnswer}
						/>
					)}
					{!answer.trim() && (
						<Button
							label="Choose a photo"
							variant="secondary"
							disabled={busy}
							onPress={() => setGallery(true)}
						/>
					)}
				</>
			)}
			<Button
				pending={busy}
				disabled={
					!(photo || answer.trim()) ||
					(!home && round?.state !== "invited" && !prompt.trim())
				}
				label={
					home
						? `Send to ${name}’s widget`
						: round?.state === "invited"
							? "Send and reveal"
							: `Seal for ${name}`
				}
				onPress={submit}
			/>
		</>
	);
	return (
		<>
			<Sheet
				inline={gallery}
				visible
				onClose={onClose}
				avoidKeyboard
				title={home ? "Our Widget" : "Open Together"}
			>
				<ScrollView
					style={{ maxHeight: height * 0.65 }}
					keyboardShouldPersistTaps="handled"
					contentContainerStyle={{ gap: 14, paddingBottom: 18 }}
				>
					{home ? (
						settings.data ? (
							<>
								<Text variant="heading">Your home screen</Text>
								<Text tone="muted">
									{selected
										? name +
											" can send photos to this widget. Anyone who sees your home screen can see them."
										: "Choose one chat for your account. This replaces the previous connection. Photos are visible outside Wave, even with app lock on."}
								</Text>
								<Button
									pending={busy}
									variant={selected ? "secondary" : "primary"}
									label={
										selected ? "Disconnect and clear photo" : `Connect ${name}`
									}
									onPress={change}
								/>
								{selected && (
									<Button
										compact
										label="Add widget to home screen"
										variant="ghost"
										onPress={() => run(pin)}
									/>
								)}
								<View className="h-px bg-border" />
								<Text variant="heading">{name}’s home screen</Text>
								{settings.data.allowed ? (
									editor
								) : (
									<Text tone="muted">
										{name} needs to connect this chat in Our Widget before you
										can send a photo.
									</Text>
								)}
							</>
						) : (
							<Text>
								{settings.isError
									? "Couldn’t load widget settings."
									: "Loading…"}
							</Text>
						)
					) : status.data === undefined ? (
						<Text>
							{status.isError ? "Couldn’t load this round." : "Loading…"}
						</Text>
					) : (
						<>
							{round && !next && <Text variant="heading">{round.prompt}</Text>}
							{open && !next ? (
								<>
									{revealed.data ? (
										<>
											<Answer name={name} value={revealed.data.theirs} />
											<Answer name="You" value={revealed.data.mine} />
										</>
									) : (
										<Text>
											{revealed.isError
												? "Couldn’t open these answers."
												: "Opening…"}
										</Text>
									)}
									<Button
										label="New round"
										variant="secondary"
										onPress={() => setNext(true)}
									/>
								</>
							) : round?.state === "waiting" ? (
								<Text tone="muted">
									Sealed. Both answers will appear here once {name} replies.
								</Text>
							) : (
								<>
									{round?.state === "invited" ? (
										<Text tone="muted">
											{name} sealed an answer. Share yours to reveal both.
										</Text>
									) : (
										<>
											<Text tone="muted">
												{open
													? "Sending replaces the previous round for both of you. "
													: ""}
												Ask a question and seal your answer or photo. Neither
												answer opens until you both reply.
											</Text>
											<TextInput
												value={prompt}
												onChangeText={setPrompt}
												maxLength={140}
												placeholder="What made you smile today?"
												placeholderTextColor={colors.muted}
												style={{ color: colors.foreground }}
												className="rounded-2xl bg-raised p-4"
											/>
										</>
									)}
									{editor}
								</>
							)}
							{round && !open && (
								<Button
									disabled={busy}
									variant="ghost"
									label={
										round.state === "invited"
											? "Decline and delete"
											: "Cancel round"
									}
									onPress={() =>
										run(async () => {
											await dismiss.mutateAsync({ chatId, id: round.id });
											await status.refetch();
											onClose();
										})
									}
								/>
							)}
						</>
					)}
					{!!hint && <Text tone="accent">{hint}</Text>}
				</ScrollView>
			</Sheet>
			{gallery && (
				<ChatGallery
					gifOnly={false}
					photoOnly
					onClose={() => setGallery(false)}
					onPick={(media, cache) => {
						setGallery(false);
						void run(async () => {
							try {
								setPhoto(await prepare(media.uri));
							} finally {
								if (cache) deleteCapture(cache);
							}
						});
					}}
				/>
			)}
		</>
	);
}
