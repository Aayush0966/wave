import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { useRef, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import PageContent from "@/components/dashboard/PageContent";
import ProfileForm from "@/components/dashboard/ProfileForm";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Text } from "@/components/ui/Text";
import { useTheme } from "@/lib/theme";
import { trpc } from "@/lib/trpc-client";

async function encodeProfilePhoto(uri: string) {
	const { ImageManipulator, SaveFormat } = await import(
		"expo-image-manipulator"
	);
	const context = ImageManipulator.manipulate(uri, {
		maxWidth: 512,
		maxHeight: 512,
	});
	try {
		const image = await context.renderAsync();
		try {
			const result = await image.saveAsync({
				format: SaveFormat.JPEG,
				compress: 0.85,
				base64: true,
			});
			if (Platform.OS !== "web") {
				try {
					new File(result.uri).delete();
				} catch {
					// The temporary file can also be reclaimed from the cache later.
				}
			}
			if (!result.base64)
				throw new Error("Couldn’t prepare that photo. Please try another one.");
			return result.base64;
		} finally {
			image.release();
		}
	} finally {
		context.release();
	}
}

export default function ProfileScreen() {
	const { colors } = useTheme();
	const profile = trpc.user.me.useQuery();
	const utils = trpc.useUtils();
	const savePhoto = trpc.user.setProfilePhoto.useMutation();
	const picking = useRef(false);
	const [pending, setPending] = useState(false);
	const [preview, setPreview] = useState<string | null>(null);
	const [photoError, setPhotoError] = useState<string | null>(null);
	const choosePhoto = async () => {
		if (picking.current) return;
		picking.current = true;
		setPending(true);
		setPhotoError(null);
		try {
			const result = await ImagePicker.launchImageLibraryAsync({
				mediaTypes: ["images"],
				allowsEditing: true,
				aspect: [1, 1],
				preferredAssetRepresentationMode:
					ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
			});
			const asset = result.canceled ? undefined : result.assets[0];
			if (!asset) return;
			setPreview(asset.uri);
			const { image } = await savePhoto.mutateAsync({
				photo: await encodeProfilePhoto(asset.uri),
			});
			utils.user.me.setData(
				undefined,
				(previous) => previous && { ...previous, image },
			);
			void utils.chat.getUserChats.invalidate();
			void utils.chat.getChatById.invalidate();
			void utils.user.getByUsername.invalidate();
		} catch (error) {
			setPhotoError(
				error instanceof Error
					? error.message
					: "Couldn’t save your photo. Please try again.",
			);
		} finally {
			picking.current = false;
			setPreview(null);
			setPending(false);
		}
	};
	return (
		<PageContent
			title="Profile"
			description="How you appear to other people."
			onRefresh={() => profile.refetch()}
		>
			{profile.isPending ? (
				<View accessibilityRole="progressbar" className="items-center py-10">
					<ActivityIndicator color={colors.accent} />
				</View>
			) : profile.isError ? (
				<EmptyState
					icon="cloud-offline-outline"
					title="Couldn't load your profile"
					description="Check your connection, then try again."
				>
					<Button label="Retry" compact onPress={() => profile.refetch()} />
				</EmptyState>
			) : (
				<>
					<View className="items-center">
						<View className="h-[168px] w-[136px] items-center justify-end rounded-t-[68px] rounded-b-[28px] border border-border bg-accent-soft pb-6">
							<Avatar
								name={profile.data.name}
								image={preview ?? profile.data.image}
								size="xl"
							/>
						</View>
						<View className="mt-4 items-center">
							<Text variant="title" numberOfLines={2} className="text-center">
								{profile.data.name}
							</Text>
							<Text variant="caption" tone="muted" numberOfLines={1}>
								@{profile.data.username}
							</Text>
						</View>
					</View>
					<View className="mt-4 mb-8 items-center gap-2">
						<Button
							label={
								profile.data.image
									? "Change profile photo"
									: "Add profile photo"
							}
							pendingLabel="Saving photo…"
							variant="secondary"
							compact
							pending={pending}
							onPress={() => void choosePhoto()}
						/>
						{photoError && (
							<Text variant="caption" tone="danger" accessibilityRole="alert">
								{photoError}
							</Text>
						)}
					</View>
					<ProfileForm
						key={profile.data.name}
						initialName={profile.data.name}
					/>
					<View className="mt-8 gap-5 border-border border-t-hairline pt-6">
						<View className="gap-1">
							<Text variant="caption" tone="muted">
								Username
							</Text>
							<Text variant="body">@{profile.data.username}</Text>
						</View>
						<View className="gap-1">
							<Text variant="caption" tone="muted">
								Email
							</Text>
							<Text variant="body">{profile.data.email}</Text>
						</View>
					</View>
				</>
			)}
		</PageContent>
	);
}
