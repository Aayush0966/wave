import { ActivityIndicator, View } from "react-native";
import PageContent from "@/components/dashboard/PageContent";
import ProfileForm from "@/components/dashboard/ProfileForm";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Text } from "@/components/ui/Text";
import { useTheme } from "@/lib/theme";
import { trpc } from "@/lib/trpc-client";

export default function ProfileScreen() {
	const { colors } = useTheme();
	const profile = trpc.user.me.useQuery();
	return (
		<PageContent
			title="Profile"
			description="How you appear to other people."
			refreshing={profile.isRefetching}
			onRefresh={() => void profile.refetch()}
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
					<Button
						label="Retry"
						compact
						onPress={() => void profile.refetch()}
					/>
				</EmptyState>
			) : (
				<>
					<View className="mb-8 flex-row items-center gap-4">
						<Avatar
							name={profile.data.name}
							image={profile.data.image}
							size="xl"
						/>
						<View className="flex-1">
							<Text variant="title" numberOfLines={2}>
								{profile.data.name}
							</Text>
							<Text variant="caption" tone="muted" numberOfLines={1}>
								@{profile.data.username}
							</Text>
						</View>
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
