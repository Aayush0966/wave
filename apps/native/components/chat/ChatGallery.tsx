import Ionicons from "@expo/vector-icons/Ionicons";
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
import { videoDurationLabel } from "@/lib/camera-capture";
import { type PickedMedia, readSelectedMedia } from "@/lib/chat-media";
import {
	createGalleryPager,
	type GalleryAlbum,
	type GalleryLocation,
	galleryBack,
	groupGalleryAlbums,
	matchesGalleryMode,
} from "@/lib/gallery-albums";
import { useTheme } from "@/lib/theme";

const pageSize = 48;
const filters = ["All", "Photos", "Videos"] as const;
type Filter = (typeof filters)[number];

const gridGap = 5;
const albumGap = 12;
let coverQueue = Promise.resolve();

function galleryQuery(
	types: MediaType[],
	albumId: string | null,
	offset: number,
	limit: number,
) {
	const query = new Query()
		.within(AssetField.MEDIA_TYPE, types)
		.orderBy({ key: AssetField.CREATION_TIME, ascending: false })
		.limit(limit)
		.offset(offset);
	if (albumId !== null) query.album(new Album(albumId));
	return query.exeForMetadata();
}

function GalleryThumbnail({
	item,
	enabled,
	album = false,
}: {
	item?: AssetMetadata | null;
	enabled: boolean;
	album?: boolean;
}) {
	const { colors } = useTheme();
	const video = item?.mediaType === MediaType.VIDEO;
	const [failedId, setFailedId] = useState<string>();
	const poster = useVideoThumbnail(item?.id ?? "", true, enabled && video);
	const source = video ? poster : item ? { uri: item.id } : undefined;
	return (
		<View
			pointerEvents="none"
			className="absolute inset-0 items-center justify-center bg-raised"
		>
			<Ionicons
				name={
					album
						? "images-outline"
						: video
							? "videocam-outline"
							: "image-outline"
				}
				size={album ? 28 : 22}
				color={colors.muted}
			/>
			{source && item && failedId !== item.id && (
				<Image
					source={source}
					contentFit="cover"
					recyclingKey={item.id}
					cachePolicy="memory"
					autoplay={false}
					transition={120}
					accessible={false}
					onError={() => setFailedId(item.id)}
					style={{ position: "absolute", inset: 0 }}
				/>
			)}
		</View>
	);
}

function GalleryTile({
	item,
	size,
	preview,
	disabled,
	selectedIndex,
	onPress,
}: {
	item: AssetMetadata;
	size: number;
	preview: boolean;
	disabled: boolean;
	selectedIndex?: number;
	onPress: () => void;
}) {
	const video = item.mediaType === MediaType.VIDEO;
	// Expo's metadata query returns milliseconds on Android and iOS.
	const duration = videoDurationLabel(item.duration ?? undefined);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={item.filename ?? (video ? "Video" : "Photo")}
			accessibilityHint={video ? "Selects this video" : "Selects this photo"}
			accessibilityState={{ disabled }}
			disabled={disabled}
			onPress={onPress}
			style={{ width: size, height: size }}
			className="items-center justify-center overflow-hidden rounded-lg bg-raised active:opacity-70"
		>
			<GalleryThumbnail item={item} enabled={preview} />
			{selectedIndex !== undefined && (
				<View
					pointerEvents="none"
					className="absolute top-1.5 right-1.5 h-6 w-6 items-center justify-center rounded-full bg-accent"
				>
					<Text variant="meta" style={{ color: "white" }}>
						{selectedIndex + 1}
					</Text>
				</View>
			)}
			{video && (
				<View
					pointerEvents="none"
					className="absolute right-1.5 bottom-1.5 flex-row items-center gap-1 rounded-md bg-black/70 px-1.5 py-1"
				>
					<Ionicons name="play" size={10} color="white" />
					{duration && (
						<Text variant="meta" style={{ color: "white" }}>
							{duration}
						</Text>
					)}
				</View>
			)}
		</Pressable>
	);
}

function AlbumCard({
	album,
	width,
	preview,
	gifOnly,
	photoOnly,
	covers,
	onPress,
}: {
	album: GalleryAlbum;
	width: number;
	preview: boolean;
	gifOnly: boolean;
	photoOnly: boolean;
	covers: Map<string, AssetMetadata | null>;
	onPress: () => void;
}) {
	const { colors } = useTheme();
	const [cover, setCover] = useState(() => covers.get(album.id));
	useEffect(() => {
		if (!preview) return;
		let active = true;
		coverQueue = coverQueue
			.then(async () => {
				if (!active) return;
				if (covers.has(album.id)) {
					setCover(covers.get(album.id));
					return;
				}
				let candidate: AssetMetadata | null = null;
				for (const id of album.sourceIds) {
					if (!active) return;
					try {
						const types =
							gifOnly || photoOnly
								? [MediaType.IMAGE]
								: [MediaType.IMAGE, MediaType.VIDEO];
						const assets = await galleryQuery(
							types,
							id,
							0,
							gifOnly || photoOnly ? 12 : 1,
						);
						candidate =
							assets.find((asset) =>
								matchesGalleryMode(asset.filename, { gifOnly, photoOnly }),
							) ?? null;
						if (candidate) break;
					} catch {
						// A read-only cover should not prevent opening any other bucket in this album.
					}
				}
				if (active) {
					covers.set(album.id, candidate);
					setCover(candidate);
				}
			})
			.catch(() => {});
		return () => {
			active = false;
		};
	}, [album, covers, gifOnly, photoOnly, preview]);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={album.title}
			accessibilityHint="Opens this album"
			onPress={onPress}
			style={{ width }}
			className="overflow-hidden rounded-md border border-border bg-raised active:opacity-70"
		>
			<View style={{ aspectRatio: 1.5 }} className="overflow-hidden bg-raised">
				<GalleryThumbnail item={cover} enabled={preview} album />
			</View>
			<View className="min-h-12 flex-row items-center gap-2 bg-surface px-3 py-2">
				<Text variant="label" className="flex-1" numberOfLines={2}>
					{album.title}
				</Text>
				<Ionicons name="chevron-forward" size={15} color={colors.muted} />
			</View>
		</Pressable>
	);
}

const previewArea = { itemVisiblePercentThreshold: 10, minimumViewTime: 80 };

function useVisibleTiles<T>(id: (item: T) => string) {
	const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
	const identity = useRef(id).current;
	const viewable = useRef(
		({ viewableItems }: { viewableItems: { item: T }[] }) => {
			setShown(new Set(viewableItems.map(({ item }) => identity(item))));
		},
	).current;
	return { shown, viewable };
}

function GalleryAlbums({
	gifOnly,
	photoOnly,
	onOpen,
	onRetry,
}: {
	gifOnly: boolean;
	photoOnly: boolean;
	onOpen: (album: GalleryAlbum) => void;
	onRetry: () => void;
}) {
	const { width, height } = useWindowDimensions();
	const { colors } = useTheme();
	const [albums, setAlbums] = useState<GalleryAlbum[]>();
	const [failed, setFailed] = useState(false);
	const covers = useRef(new Map<string, AssetMetadata | null>()).current;
	const { shown, viewable } = useVisibleTiles<GalleryAlbum>((item) => item.id);
	useEffect(() => {
		let active = true;
		void Album.getAlbumsMetadata()
			.then((items) => {
				if (active) setAlbums(groupGalleryAlbums(items));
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
			numColumns={2}
			keyExtractor={(item) => item.id}
			initialNumToRender={6}
			maxToRenderPerBatch={4}
			windowSize={5}
			viewabilityConfig={previewArea}
			onViewableItemsChanged={viewable}
			keyboardShouldPersistTaps="always"
			showsVerticalScrollIndicator={false}
			style={{ height: height * 0.55 }}
			contentContainerStyle={{ paddingBottom: 8 }}
			columnWrapperStyle={{ gap: albumGap, marginBottom: albumGap }}
			renderItem={({ item }) => (
				<AlbumCard
					album={item}
					width={Math.floor((width - 32 - albumGap) / 2)}
					preview={shown.has(item.id)}
					gifOnly={gifOnly}
					photoOnly={photoOnly}
					covers={covers}
					onPress={() => onOpen(item)}
				/>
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
						<>
							<Ionicons name="albums-outline" size={28} color={colors.muted} />
							<Text variant="label">No albums found</Text>
						</>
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
	albumIds,
	gifOnly,
	photoOnly,
	busy,
	selectedIds,
	onPick,
}: {
	filter: Filter;
	albumIds: readonly string[] | null;
	gifOnly: boolean;
	photoOnly: boolean;
	busy: boolean;
	selectedIds?: ReadonlyMap<string, number>;
	onPick: (item: AssetMetadata) => void;
}) {
	const { width, height } = useWindowDimensions();
	const { colors } = useTheme();
	const [items, setItems] = useState<AssetMetadata[]>([]);
	const [loading, setLoading] = useState(true);
	const [failed, setFailed] = useState(false);
	const { shown, viewable } = useVisibleTiles<AssetMetadata>((item) => item.id);
	const page = useRef<{
		more: boolean;
		loading: boolean;
		active: boolean;
		next: () => Promise<{ items: AssetMetadata[]; more: boolean }>;
	}>(null);
	const load = useCallback(async () => {
		const state = page.current;
		if (!state || state.loading || !state.more) return;
		state.loading = true;
		setLoading(true);
		setFailed(false);
		try {
			const result = await state.next();
			if (!state.active) return;
			state.more = result.more;
			setItems((existing) => [...existing, ...result.items]);
		} catch {
			if (state.active) setFailed(true);
		} finally {
			state.loading = false;
			if (state.active) setLoading(false);
		}
	}, []);

	useEffect(() => {
		const types =
			photoOnly || gifOnly || filter === "Photos"
				? [MediaType.IMAGE]
				: filter === "Videos"
					? [MediaType.VIDEO]
					: [MediaType.IMAGE, MediaType.VIDEO];
		const next = createGalleryPager(
			(id, offset, limit) => galleryQuery(types, id, offset, limit),
			albumIds,
			{ gifOnly, photoOnly },
			pageSize,
		);
		const state = {
			more: true,
			loading: false,
			active: true,
			next: () => next(() => state.active),
		};
		page.current = state;
		void load();
		return () => {
			state.active = false;
		};
	}, [albumIds, filter, gifOnly, load, photoOnly]);

	const size = Math.floor((width - 32 - gridGap * 2) / 3);
	const spinner = (
		<ActivityIndicator
			color={colors.accent}
			className="py-4"
			accessibilityLabel="Loading media"
		/>
	);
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
			initialNumToRender={12}
			maxToRenderPerBatch={9}
			windowSize={5}
			viewabilityConfig={previewArea}
			onViewableItemsChanged={viewable}
			renderItem={({ item }) => (
				<GalleryTile
					item={item}
					size={size}
					preview={shown.has(item.id)}
					disabled={busy}
					selectedIndex={selectedIds?.get(item.id)}
					onPress={() => onPick(item)}
				/>
			)}
			onEndReached={() => {
				if (!failed) void load();
			}}
			onEndReachedThreshold={0.5}
			keyboardShouldPersistTaps="handled"
			showsVerticalScrollIndicator={false}
			style={{ height: height * 0.55 }}
			contentContainerStyle={{ paddingBottom: 8 }}
			columnWrapperStyle={{ gap: gridGap, marginBottom: gridGap }}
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
										: photoOnly || filter === "Photos"
											? "No photos found"
											: filter === "Videos"
												? "No videos found"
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
	multiple = false,
	onClose,
	onClosed,
	onPick,
	onPickMultiple,
}: {
	gifOnly: boolean;
	photoOnly?: boolean;
	visible?: boolean;
	multiple?: boolean;
	onClose: () => void;
	onClosed?: () => void;
	onPick: (media: PickedMedia, cacheUri?: string) => void;
	onPickMultiple?: (medias: PickedMedia[]) => void;
}) {
	const { colors } = useTheme();
	const [permission, setPermission] = useState<PermissionResponse>();
	const [filter, setFilter] = useState<Filter>("All");
	const [location, setLocation] = useState<GalleryLocation>({ view: "recent" });
	const selectedAlbum = location.view === "album" ? location.album : null;
	const [opening, setOpening] = useState(false);
	const [revision, setRevision] = useState(0);
	const [error, setError] = useState("");
	const [selected, setSelected] = useState<AssetMetadata[]>([]);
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

	const prepare = async (
		item: AssetMetadata,
	): Promise<PickedMedia | null> => {
		let cached: File | undefined;
		let retained = false;
		try {
			const asset = new Asset(item.id);
			let uri = Platform.OS === "android" ? item.id : await asset.getUri();
			let name = item.filename ?? (await asset.getFilename());
			if (!active.current) return null;
			if (photoOnly && /\.gif$/i.test(name)) {
				if (active.current) setError("Choose a still photo.");
				return null;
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
			if (!active.current) return null;
			const result = readSelectedMedia(
				{
					uri,
					fileName: name,
					duration: item.duration ?? undefined,
				},
				gifOnly,
			);
			if ("error" in result) {
				if (active.current) setError(result.error);
				return null;
			}
			if (Platform.OS === "android" && !cached) {
				cached = new File(
					Paths.cache,
					`gallery-${randomUUID()}.${name.split(".").pop()?.toLowerCase()}`,
				);
				await new File(uri).copy(cached);
				result.media.uri = cached.uri;
			}
			retained = true;
			return result.media;
		} catch {
			if (active.current)
				setError("Couldn’t open this item. Try another photo or video.");
			return null;
		} finally {
			if (!retained && cached?.exists) cached.delete();
		}
	};

	const choose = async (item: AssetMetadata) => {
		if (!active.current || choosing.current) return;
		choosing.current = true;
		setOpening(true);
		setError("");
		try {
			const media = await prepare(item);
			if (media && active.current) onPick(media, media.uri);
		} finally {
			choosing.current = false;
			if (active.current) setOpening(false);
		}
	};

	const toggle = (item: AssetMetadata) => {
		setSelected((current) =>
			current.some((entry) => entry.id === item.id)
				? current.filter((entry) => entry.id !== item.id)
				: [...current, item],
		);
	};

	const chooseMany = async () => {
		if (!active.current || choosing.current || !selected.length) return;
		choosing.current = true;
		setOpening(true);
		setError("");
		try {
			const medias: PickedMedia[] = [];
			for (const item of selected) {
				const media = await prepare(item);
				if (media) medias.push(media);
			}
			if (medias.length && active.current) {
				if (onPickMultiple) onPickMultiple(medias);
				else if (medias[0]) onPick(medias[0], medias[0].uri);
			}
		} finally {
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
			<View className="mb-3 flex-row items-center gap-2">
				{selectedAlbum && (
					<IconButton
						icon="chevron-back"
						label="Back to albums"
						onPress={back}
					/>
				)}
				<View className="flex-1">
					<Text variant="meta" tone="muted" className="tracking-wider">
						ON THIS DEVICE
					</Text>
					<Text variant="title" accessibilityRole="header" numberOfLines={1}>
						{selectedAlbum?.title ??
							(gifOnly ? "GIFs" : photoOnly ? "Choose a photo" : "Gallery")}
					</Text>
				</View>
				<IconButton icon="close" label="Close gallery" onPress={close} />
			</View>
			{permission?.granted ? (
				<>
					{!selectedAlbum && (
						<View
							className="mb-2 flex-row gap-1 rounded-md border border-border bg-raised p-1"
							accessibilityRole="tablist"
						>
							{(["recent", "albums"] as const).map((view) => {
								const selected = view === location.view;
								return (
									<Pressable
										key={view}
										accessibilityRole="tab"
										accessibilityState={{ selected, disabled: opening }}
										disabled={opening}
										onPress={() => setLocation({ view })}
										className={`min-h-11 flex-1 flex-row items-center justify-center gap-2 rounded-lg ${selected ? "bg-surface" : "active:opacity-70"}`}
									>
										<Ionicons
											name={
												view === "recent" ? "time-outline" : "albums-outline"
											}
											size={17}
											color={selected ? colors.foreground : colors.muted}
										/>
										<Text variant="label" tone={selected ? "default" : "muted"}>
											{view === "recent" ? "Recents" : "Albums"}
										</Text>
									</Pressable>
								);
							})}
						</View>
					)}
					{location.view !== "albums" && !gifOnly && !photoOnly && (
						<View
							className="mb-2 flex-row border-border border-b-hairline"
							accessibilityRole="tablist"
						>
							{filters.map((choice) => {
								const selected = filter === choice;
								return (
									<Pressable
										key={choice}
										accessibilityRole="tab"
										accessibilityState={{ selected, disabled: opening }}
										disabled={opening}
										onPress={() => setFilter(choice)}
										className={`min-h-11 flex-1 items-center justify-center border-b-2 ${selected ? "border-accent" : "border-transparent"}`}
									>
										<Text variant="label" tone={selected ? "accent" : "muted"}>
											{choice}
										</Text>
									</Pressable>
								);
							})}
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
							gifOnly={gifOnly}
							photoOnly={photoOnly}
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
							albumIds={selectedAlbum?.sourceIds ?? null}
							gifOnly={gifOnly}
							photoOnly={photoOnly}
							busy={opening}
							selectedIds={
								multiple
									? new Map(selected.map((item, index) => [item.id, index]))
									: undefined
							}
							onPick={(item) =>
								multiple ? toggle(item) : void choose(item)
							}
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
			{multiple && selected.length > 0 && (
				<Button
					label={`Add ${selected.length} ${selected.length === 1 ? "item" : "items"}`}
					pending={opening}
					onPress={() => void chooseMany()}
				/>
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
