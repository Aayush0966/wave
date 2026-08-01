import Ionicons from "@expo/vector-icons/Ionicons";
import { voiceTime } from "@wave/db/schemas/voice";
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import {
	Album,
	Asset,
	AssetField,
	type AssetMetadata,
	getPermissionsAsync,
	MediaType,
	type PermissionResponse,
	presentPermissionsPicker,
	Query,
	requestPermissionsAsync,
} from "expo-media-library";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	FlatList,
	Linking,
	Platform,
	Pressable,
	useWindowDimensions,
	View,
} from "react-native";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { useVideoThumbnail } from "@/hooks/useVideoThumbnail";
import { type PickedMedia, readSelectedMedia } from "@/lib/chat-media";
import {
	type GalleryAlbum,
	type GalleryLocation,
	galleryBack,
	readGalleryPage,
} from "@/lib/gallery-albums";
import { useTheme } from "@/lib/theme";

const pageSize = 48;
const filters = ["All", "Photos", "Videos"] as const;
type Filter = (typeof filters)[number];

function GalleryTile({
	item,
	size,
	disabled,
	onPress,
}: {
	item: AssetMetadata;
	size: number;
	disabled: boolean;
	onPress: () => void;
}) {
	const { colors } = useTheme();
	const video = item.mediaType === MediaType.VIDEO;
	const useNativeFrame = video && Platform.OS === "android";
	const thumbnail = useVideoThumbnail(item.id, true, useNativeFrame);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={item.filename ?? (video ? "Video" : "Photo")}
			disabled={disabled}
			onPress={onPress}
			style={{ width: size, height: size, margin: 2 }}
			className="items-center justify-center overflow-hidden rounded-lg bg-raised active:opacity-70"
		>
			<Ionicons
				name={video ? "videocam-outline" : "image-outline"}
				size={22}
				color={colors.muted}
			/>
			{(!useNativeFrame || thumbnail) && (
				<Image
					source={thumbnail ?? { uri: item.id }}
					contentFit="cover"
					recyclingKey={item.id}
					style={{ position: "absolute", inset: 0 }}
				/>
			)}
			{video && (
				<View className="absolute right-1 bottom-1 flex-row items-center gap-1 rounded-full bg-black/75 px-2 py-1">
					<Ionicons name="play" size={10} color="white" />
					{item.duration != null && (
						<Text variant="meta" style={{ color: "white" }}>
							{voiceTime(item.duration)}
						</Text>
					)}
				</View>
			)}
		</Pressable>
	);
}

function GalleryAlbums({
	onOpen,
	onRetry,
}: {
	onOpen: (album: GalleryAlbum) => void;
	onRetry: () => void;
}) {
	const { height } = useWindowDimensions();
	const { colors } = useTheme();
	const [albums, setAlbums] = useState<GalleryAlbum[]>();
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		let active = true;
		void Album.getAlbumsMetadata()
			.then((items) => {
				if (!active) return;
				setAlbums(
					items.map(({ id, title }) => ({
						id,
						title: title || "Untitled album",
					})),
				);
			})
			.catch(() => {
				if (active) setFailed(true);
			});
		return () => {
			active = false;
		};
	}, []);
	return (
		<FlatList
			data={albums ?? []}
			keyExtractor={(item) => item.id}
			keyboardShouldPersistTaps="always"
			style={{ height: height * 0.53 }}
			renderItem={({ item }) => (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={item.title}
					accessibilityHint="Opens this album"
					onPress={() => onOpen(item)}
					className="min-h-14 flex-row items-center gap-3 border-border border-b-hairline px-3 py-2 active:bg-raised"
				>
					<Ionicons name="folder-outline" size={23} color={colors.accent} />
					<Text className="flex-1" numberOfLines={2}>
						{item.title}
					</Text>
					<Ionicons name="chevron-forward" size={18} color={colors.muted} />
				</Pressable>
			)}
			ListEmptyComponent={
				<View className="items-center gap-3 px-5 py-12">
					{failed ? (
						<>
							<Text variant="label">Couldn’t load your albums</Text>
							<Button
								label="Retry"
								compact
								variant="secondary"
								onPress={onRetry}
							/>
						</>
					) : albums ? (
						<Text variant="label">No albums found</Text>
					) : (
						<ActivityIndicator
							color={colors.accent}
							accessibilityLabel="Loading albums"
						/>
					)}
				</View>
			}
		/>
	);
}

function GalleryGrid({
	filter,
	albumId,
	gifOnly,
	photoOnly,
	busy,
	onPick,
}: {
	filter: Filter;
	albumId: string | null;
	gifOnly: boolean;
	photoOnly: boolean;
	busy: boolean;
	onPick: (item: AssetMetadata) => void;
}) {
	const { width, height } = useWindowDimensions();
	const { colors } = useTheme();
	const [items, setItems] = useState<AssetMetadata[]>([]);
	const [loading, setLoading] = useState(true);
	const [failed, setFailed] = useState(false);
	const page = useRef({ offset: 0, more: true, loading: false, active: true });
	const load = useCallback(async () => {
		const state = page.current;
		if (state.loading || !state.more) return;
		state.loading = true;
		setLoading(true);
		setFailed(false);
		try {
			const types =
				photoOnly || gifOnly || filter === "Photos"
					? [MediaType.IMAGE]
					: filter === "Videos"
						? [MediaType.VIDEO]
						: [MediaType.IMAGE, MediaType.VIDEO];
			const result = await readGalleryPage(
				(id, offset, limit) => {
					const query = new Query()
						.within(AssetField.MEDIA_TYPE, types)
						.orderBy({ key: AssetField.CREATION_TIME, ascending: false })
						.limit(limit)
						.offset(offset);
					if (id !== null) query.album(new Album(id));
					return query.exeForMetadata();
				},
				{
					albumId,
					offset: state.offset,
					limit: pageSize,
					gifOnly,
					photoOnly,
					active: () => state.active,
				},
			);
			if (!state.active) return;
			state.offset = result.offset;
			state.more = result.more;
			setItems((existing) => {
				const seen = new Set(existing.map((asset) => asset.id));
				return [
					...existing,
					...result.items.filter((asset) => !seen.has(asset.id)),
				];
			});
		} catch {
			if (state.active) setFailed(true);
		} finally {
			state.loading = false;
			if (state.active) setLoading(false);
		}
	}, [albumId, filter, gifOnly, photoOnly]);

	useEffect(() => {
		page.current = { offset: 0, more: true, loading: false, active: true };
		const state = page.current;
		void load();
		return () => {
			state.active = false;
		};
	}, [load]);

	const size = Math.floor((width - 32) / 3) - 4;
	const spinner = <ActivityIndicator color={colors.accent} className="py-4" />;
	const retry = (
		<Button
			label="Retry"
			compact
			variant="secondary"
			onPress={() => void load()}
		/>
	);
	return (
		<FlatList
			data={items}
			numColumns={3}
			keyExtractor={(item) => item.id}
			renderItem={({ item }) => (
				<GalleryTile
					item={item}
					size={size}
					disabled={busy}
					onPress={() => onPick(item)}
				/>
			)}
			onEndReached={() => {
				if (!failed) void load();
			}}
			onEndReachedThreshold={0.5}
			keyboardShouldPersistTaps="handled"
			style={{ height: height * 0.53 }}
			ListEmptyComponent={
				<View className="items-center gap-3 px-5 py-12">
					{loading ? (
						spinner
					) : (
						<>
							<Ionicons name="images-outline" size={28} color={colors.muted} />
							<Text variant="label">
								{failed
									? "Couldn’t load your gallery"
									: gifOnly
										? "No GIFs found"
										: photoOnly
											? "No photos found"
											: "No media found"}
							</Text>
							{failed && retry}
						</>
					)}
				</View>
			}
			ListFooterComponent={
				items.length
					? loading
						? spinner
						: failed
							? retry
							: undefined
					: undefined
			}
		/>
	);
}

export default function ChatGallery({
	gifOnly,
	photoOnly = false,
	visible = true,
	onClose,
	onClosed,
	onPick,
}: {
	gifOnly: boolean;
	photoOnly?: boolean;
	visible?: boolean;
	onClose: () => void;
	onClosed?: () => void;
	onPick: (media: PickedMedia, cacheUri?: string) => void;
}) {
	const { colors } = useTheme();
	const [permission, setPermission] = useState<PermissionResponse>();
	const [filter, setFilter] = useState<Filter>("All");
	const [location, setLocation] = useState<GalleryLocation>({ view: "recent" });
	const selectedAlbum = location.view === "album" ? location.album : null;
	const [opening, setOpening] = useState(false);
	const [revision, setRevision] = useState(0);
	const [error, setError] = useState("");
	const choosing = useRef(false);
	const active = useRef(visible);
	const close = () => {
		// The parent can keep this sheet mounted during its exit animation.
		active.current = false;
		onClose();
	};
	const back = () => {
		const previous = galleryBack(location);
		if (previous && !choosing.current) setLocation(previous);
		else close();
	};
	const access = photoOnly || gifOnly ? "photos" : "media";
	const loadPermission = useCallback(
		async (ask: boolean) => {
			const types: ("photo" | "video")[] =
				access === "photos" ? ["photo"] : ["photo", "video"];
			try {
				let result = await getPermissionsAsync(false, types);
				if (ask && !result.granted && result.canAskAgain)
					result = await requestPermissionsAsync(false, types);
				if (active.current) setPermission(result);
			} catch {
				if (active.current) setError("Couldn’t access your photo library.");
			}
		},
		[access],
	);

	useEffect(() => {
		active.current = visible;
		if (visible) void loadPermission(true);
		return () => {
			active.current = false;
		};
	}, [loadPermission, visible]);

	const choose = async (item: AssetMetadata) => {
		if (!active.current || choosing.current) return;
		choosing.current = true;
		setOpening(true);
		setError("");
		let cached: File | undefined;
		let retained = false;
		try {
			const asset = new Asset(item.id);
			let uri = Platform.OS === "android" ? item.id : await asset.getUri();
			let name = item.filename ?? (await asset.getFilename());
			if (!active.current) return;
			if (photoOnly && /\.gif$/i.test(name)) {
				if (active.current) setError("Choose a still photo for your sticker.");
				return;
			}
			if (
				/\.(heic|heif)$/i.test(name) &&
				item.mediaType === MediaType.IMAGE &&
				!gifOnly
			) {
				const context = ImageManipulator.manipulate(uri);
				try {
					const image = await context.renderAsync();
					try {
						uri = (
							await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 })
						).uri;
						cached = new File(uri);
						name = name.replace(/\.(heic|heif)$/i, ".jpg");
					} finally {
						image.release();
					}
				} finally {
					context.release();
				}
			}
			if (!active.current) return;
			const result = readSelectedMedia(
				{
					uri,
					fileName: name,
					duration:
						item.duration == null
							? undefined
							: Math.round(item.duration * 1000),
				},
				gifOnly,
			);
			if ("error" in result) {
				if (active.current) setError(result.error);
				return;
			}
			if (Platform.OS === "android" && !cached) {
				cached = new File(
					Paths.cache,
					`gallery-${randomUUID()}.${name.split(".").pop()?.toLowerCase()}`,
				);
				await new File(uri).copy(cached);
				result.media.uri = cached.uri;
			}
			if (active.current) {
				retained = true;
				onPick(result.media, cached?.uri);
			}
		} catch {
			if (active.current)
				setError("Couldn’t open this item. Try another photo or video.");
		} finally {
			if (!retained && cached?.exists) cached.delete();
			choosing.current = false;
			if (active.current) setOpening(false);
		}
	};
	return (
		<Sheet
			visible={visible}
			onClose={close}
			onClosed={onClosed}
			onRequestClose={back}
		>
			<View className="flex-row items-center gap-2 pb-2">
				{location.view !== "recent" && (
					<IconButton
						icon="chevron-back"
						label={selectedAlbum ? "Back to albums" : "Back to recent media"}
						onPress={back}
					/>
				)}
				<Text
					className="flex-1"
					variant="heading"
					accessibilityRole="header"
					numberOfLines={1}
				>
					{selectedAlbum?.title ??
						(location.view === "albums"
							? "Albums"
							: gifOnly
								? "Choose a GIF"
								: photoOnly
									? "Choose a photo"
									: "Choose a photo or video")}
				</Text>
				<IconButton icon="close" label="Close gallery" onPress={close} />
			</View>
			{permission?.granted ? (
				<>
					{location.view === "recent" && (
						<Button
							label="Albums"
							disabled={opening}
							compact
							variant="secondary"
							onPress={() => setLocation({ view: "albums" })}
						/>
					)}
					{location.view !== "albums" && !gifOnly && !photoOnly && (
						<View className="flex-row gap-2 pb-3" accessibilityRole="tablist">
							{filters.map((choice) => (
								<Pressable
									key={choice}
									accessibilityRole="tab"
									accessibilityState={{
										selected: filter === choice,
										disabled: opening,
									}}
									disabled={opening}
									onPress={() => setFilter(choice)}
									className={`min-h-10 justify-center rounded-full px-4 ${filter === choice ? "bg-accent-soft" : "bg-raised"}`}
								>
									<Text
										variant="label"
										tone={filter === choice ? "accent" : "muted"}
									>
										{choice}
									</Text>
								</Pressable>
							))}
						</View>
					)}
					{permission.accessPrivileges === "limited" && (
						<Button
							label="Manage allowed media"
							compact
							variant="secondary"
							onPress={() => {
								void presentPermissionsPicker(
									access === "photos" ? ["photo"] : ["photo", "video"],
								)
									.then(() => loadPermission(false))
									.then(() => setRevision((previous) => previous + 1))
									.catch(() => setError("Couldn’t update photo access."));
							}}
						/>
					)}
					{location.view === "albums" ? (
						<GalleryAlbums
							key={revision}
							onRetry={() => setRevision((value) => value + 1)}
							onOpen={(album) => {
								setFilter("All");
								setLocation({ view: "album", album });
							}}
						/>
					) : (
						<GalleryGrid
							key={JSON.stringify([selectedAlbum?.id, filter, revision])}
							filter={filter}
							albumId={selectedAlbum?.id ?? null}
							gifOnly={gifOnly}
							photoOnly={photoOnly}
							busy={opening}
							onPick={(item) => void choose(item)}
						/>
					)}
				</>
			) : (
				<View className="items-center gap-3 py-8">
					{permission ? (
						<>
							<Text>Allow photo library access to choose an attachment.</Text>
							<Button
								label={
									permission.canAskAgain ? "Allow access" : "Open Settings"
								}
								onPress={() => {
									if (permission.canAskAgain) void loadPermission(true);
									else void Linking.openSettings();
								}}
							/>
						</>
					) : error ? (
						<Button
							label="Retry"
							compact
							onPress={() => {
								setError("");
								void loadPermission(true);
							}}
						/>
					) : (
						<ActivityIndicator
							color={colors.accent}
							accessibilityLabel="Opening gallery"
						/>
					)}
				</View>
			)}
			{opening && (
				<ActivityIndicator
					color={colors.accent}
					accessibilityLabel="Opening attachment"
				/>
			)}
			{error && (
				<Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
					{error}
				</Text>
			)}
		</Sheet>
	);
}
