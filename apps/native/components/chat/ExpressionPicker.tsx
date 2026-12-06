import Ionicons from "@expo/vector-icons/Ionicons";
import { gifOriginUrl } from "@wave/db/schemas/catalog-gif";
import {
	type PickerEntry,
	pickerGroups,
	searchPicker,
} from "@wave/state/emoji/picker";
import { useGifSearch } from "@wave/state/emoji/useGifSearch";
import { Image } from "expo-image";
import { useMemo, useRef, useState } from "react";
import {
	FlatList,
	Linking,
	Pressable,
	ScrollView,
	TextInput,
	useWindowDimensions,
	View,
} from "react-native";
import { Text } from "@/components/ui/Text";
import { env } from "@/lib/env";
import { haptics } from "@/lib/haptics";
import type { LibrarySticker } from "@/lib/stickers";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import StickerImage from "./StickerImage";

/** Your sticker library. Long-press one to remove it. */
function StickerGrid({
	onSticker,
	onNewSticker,
	height,
}: {
	onSticker: (sticker: LibrarySticker) => void;
	onNewSticker: () => void;
	height: number;
}) {
	const { colors } = useTheme();
	const utils = trpc.useUtils();
	const stickers = trpc.sticker.list.useQuery(undefined, { staleTime: 60_000 });
	const [removing, setRemoving] = useState<string | null>(null);
	const remove = trpc.sticker.remove.useMutation({
		onSuccess: () => {
			setRemoving(null);
			void utils.sticker.list.invalidate();
		},
		onError: () => toast.error("Could not remove the sticker."),
	});
	const tiles: (LibrarySticker | "new")[] = ["new", ...(stickers.data ?? [])];
	return (
		<View style={{ height }}>
			<FlatList
				data={tiles}
				numColumns={4}
				nestedScrollEnabled
				keyboardShouldPersistTaps="handled"
				keyExtractor={(item) => (item === "new" ? "new" : item.id)}
				ListFooterComponent={
					stickers.isLoading ? (
						<Text variant="caption" tone="muted" className="p-3">
							Loading stickers…
						</Text>
					) : stickers.data?.length === 0 ? (
						<Text variant="caption" tone="muted" className="px-3 pt-1">
							Make your first sticker from a photo: a face, a pet, a place you
							both love.
						</Text>
					) : undefined
				}
				renderItem={({ item }) =>
					item === "new" ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Make a sticker from a photo"
							onPress={onNewSticker}
							style={{ width: "25%", height: 84, padding: 6 }}
						>
							<View
								className="flex-1 items-center justify-center rounded-2xl border border-dashed"
								style={{ borderColor: colors.border }}
							>
								<Ionicons name="add" size={26} color={colors.accent} />
								<Text variant="meta" tone="muted">
									New
								</Text>
							</View>
						</Pressable>
					) : (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Send sticker"
							accessibilityHint="Long press to remove it from your library"
							onPress={() => {
								if (removing === item.id) return;
								setRemoving(null);
								onSticker(item);
							}}
							onLongPress={() => {
								haptics.lift();
								setRemoving(item.id);
							}}
							style={{
								width: "25%",
								height: 84,
								alignItems: "center",
								justifyContent: "center",
							}}
						>
							<View style={{ opacity: removing === item.id ? 0.35 : 1 }}>
								<StickerImage url={item.imageUrl} size={72} />
							</View>
							{removing === item.id && (
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Remove sticker"
									disabled={remove.isPending}
									onPress={() => remove.mutate({ id: item.id })}
									className="absolute items-center justify-center rounded-full px-3 py-1.5"
									style={{ backgroundColor: colors.danger }}
								>
									<Text variant="meta" style={{ color: "#FFFFFF" }}>
										{remove.isPending ? "Removing…" : "Remove"}
									</Text>
								</Pressable>
							)}
						</Pressable>
					)
				}
			/>
		</View>
	);
}

export default function ExpressionPicker({
	onEmoji,
	onGif,
	onLibrary,
	onSticker,
	onNewSticker,
}: {
	onEmoji: (emoji: string) => void;
	onGif?: (entry: PickerEntry) => void;
	onLibrary: () => void;
	onSticker?: (sticker: LibrarySticker) => void;
	onNewSticker?: () => void;
}) {
	const { colors } = useTheme();
	const [gifs, setGifs] = useState(false);
	const [stickers, setStickers] = useState(false);
	const showStickers = stickers && !!onSticker && !!onNewSticker;
	const [query, setQuery] = useState("");
	const [group, setGroup] = useState("");
	const showGifs = gifs && !!onGif;
	const activeGroup = !showGifs && group === "GIPHY" ? "" : group;
	const local = useMemo(
		() => searchPicker(query, activeGroup, showGifs),
		[query, activeGroup, showGifs],
	);
	const library = showGifs && activeGroup === "GIPHY";
	const online = useGifSearch(env.serverUrl, query, library, env.giphyKey);
	const results = library ? online.items : local;
	const groups = showGifs
		? ["GIPHY", "", ...pickerGroups]
		: ["", ...pickerGroups];
	const list = useRef<FlatList<PickerEntry>>(null);
	const reset = () =>
		list.current?.scrollToOffset({ offset: 0, animated: false });
	const { height } = useWindowDimensions();
	return (
		<View className="mx-2.5 mt-1 rounded-2xl bg-raised p-2">
			<View className="flex-row items-center gap-2">
				{[
					{ label: "Emoji", selected: !showGifs && !showStickers, gif: false },
					...(onGif
						? [
								{
									label: "GIFs",
									selected: showGifs && !showStickers,
									gif: true,
								},
							]
						: []),
				].map(({ label, selected, gif }) => (
					<Pressable
						key={label}
						accessibilityRole="tab"
						accessibilityState={{ selected }}
						onPress={() => {
							setStickers(false);
							setGifs(gif);
							setGroup(gif ? "GIPHY" : "");
							reset();
						}}
						className={`rounded-full px-4 py-2 ${selected ? "bg-surface" : ""}`}
					>
						<Text variant="label">{label}</Text>
					</Pressable>
				))}
				{onSticker && onNewSticker && (
					<Pressable
						accessibilityRole="tab"
						accessibilityState={{ selected: showStickers }}
						onPress={() => setStickers(true)}
						className={`rounded-full px-4 py-2 ${showStickers ? "bg-surface" : ""}`}
					>
						<Text variant="label">Stickers</Text>
					</Pressable>
				)}
				{showGifs && !showStickers && (
					<Pressable
						accessibilityRole="button"
						onPress={onLibrary}
						className="ml-auto p-2"
					>
						<Text variant="caption">From library</Text>
					</Pressable>
				)}
			</View>
			{showStickers ? (
				<StickerGrid
					onSticker={onSticker}
					onNewSticker={onNewSticker}
					height={Math.min(260, height * 0.3)}
				/>
			) : (
				<>
					<TextInput
						value={query}
						onChangeText={(v) => {
							setQuery(v);
							reset();
						}}
						accessibilityLabel={showGifs ? "Search GIFs" : "Search emoji"}
						placeholder={showGifs ? "Search GIFs" : "Search emoji"}
						placeholderTextColor={colors.subtle}
						returnKeyType="search"
						className="my-1 rounded-xl bg-surface px-3 py-2 text-foreground"
					/>
					<View>
						<ScrollView
							horizontal
							showsHorizontalScrollIndicator={false}
							keyboardShouldPersistTaps="handled"
						>
							{groups.map((g) => (
								<Pressable
									key={g}
									accessibilityRole="button"
									accessibilityState={{ selected: activeGroup === g }}
									onPress={() => {
										setGroup(g);
										reset();
									}}
									className={`rounded-full px-2.5 py-1.5 ${g === activeGroup ? "bg-surface" : ""}`}
								>
									<Text
										variant="meta"
										tone={g === activeGroup ? "default" : "muted"}
									>
										{g || (showGifs ? "Animated emoji" : "All")}
									</Text>
								</Pressable>
							))}
						</ScrollView>
					</View>
					<View style={{ height: Math.min(196, height * 0.21) }}>
						<FlatList
							key={showGifs ? "gif" : "emoji"}
							ref={list}
							keyboardShouldPersistTaps="handled"
							nestedScrollEnabled
							data={results}
							keyExtractor={(item) => item.symbol}
							numColumns={showGifs ? 4 : 8}
							initialNumToRender={4}
							windowSize={3}
							ListEmptyComponent={
								<Text variant="caption" tone="muted" className="p-3">
									{library && online.loading
										? "Loading GIFs…"
										: library && online.error
											? online.errorMessage || "Could not load GIFs"
											: "No matches"}
								</Text>
							}
							ListFooterComponent={
								library && (online.next !== null || online.error) ? (
									<Pressable
										accessibilityRole="button"
										disabled={online.loading}
										onPress={online.error ? online.retry : online.more}
										className="items-center p-2"
									>
										<Text variant="caption">
											{online.loading
												? "Loading GIFs…"
												: online.error
													? "Retry GIF search"
													: "More GIFs"}
										</Text>
									</Pressable>
								) : undefined
							}
							renderItem={({ item }) => (
								<Pressable
									accessibilityRole="button"
									accessibilityLabel={`Insert ${item.name}${showGifs ? " GIF" : ""}`}
									style={{
										width: showGifs ? "25%" : "12.5%",
										height: showGifs ? 64 : 42,
										alignItems: "center",
										justifyContent: "center",
									}}
									onPress={() =>
										showGifs ? onGif?.(item) : onEmoji(item.symbol)
									}
								>
									{showGifs && item.gifId ? (
										<Image
											recyclingKey={item.gifId}
											source={{
												uri: item.preview ?? gifOriginUrl(item.gifId, true),
											}}
											style={{ width: 55, height: 55 }}
											contentFit="contain"
										/>
									) : (
										<Text style={{ fontSize: 24, lineHeight: 34 }}>
											{item.symbol}
										</Text>
									)}
								</Pressable>
							)}
						/>
					</View>
					{showGifs && library && (
						<View className="flex-row items-center justify-end">
							<Text
								accessibilityRole="link"
								onPress={() => void Linking.openURL("https://giphy.com/")}
								variant="meta"
								tone="muted"
							>
								Powered by GIPHY
							</Text>
						</View>
					)}
					{showGifs && !library && (
						<View className="flex-row items-center justify-end gap-2">
							<Text
								accessibilityRole="link"
								onPress={() =>
									void Linking.openURL(
										"https://googlefonts.github.io/noto-emoji-animation/",
									)
								}
								variant="meta"
								tone="muted"
							>
								Google Noto Emoji
							</Text>
							<Text
								accessibilityRole="link"
								onPress={() =>
									void Linking.openURL(
										"https://creativecommons.org/licenses/by/4.0/",
									)
								}
								variant="meta"
								tone="muted"
							>
								CC BY 4.0
							</Text>
						</View>
					)}
				</>
			)}
		</View>
	);
}
