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
import { useTheme } from "@/lib/theme";

export default function ExpressionPicker({
	onEmoji,
	onGif,
	onLibrary,
}: {
	onEmoji: (emoji: string) => void;
	onGif?: (entry: PickerEntry) => void;
	onLibrary: () => void;
}) {
	const { colors } = useTheme();
	const [gifs, setGifs] = useState(false);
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
				{(onGif ? ["Emoji", "GIFs"] : ["Emoji"]).map((label, i) => (
					<Pressable
						key={label}
						accessibilityRole="tab"
						accessibilityState={{ selected: showGifs === !!i }}
						onPress={() => {
							setGifs(!!i);
							setGroup(i ? "GIPHY" : "");
							reset();
						}}
						className={`rounded-full px-4 py-2 ${showGifs === !!i ? "bg-surface" : ""}`}
					>
						<Text variant="label">{label}</Text>
					</Pressable>
				))}
				{showGifs && (
					<Pressable
						accessibilityRole="button"
						onPress={onLibrary}
						className="ml-auto p-2"
					>
						<Text variant="caption">From library</Text>
					</Pressable>
				)}
			</View>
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
							onPress={() => (showGifs ? onGif?.(item) : onEmoji(item.symbol))}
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
		</View>
	);
}
