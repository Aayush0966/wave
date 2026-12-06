import { useChatStore } from "@wave/state";
import { router } from "expo-router";
import { View } from "react-native";
import PageContent from "@/components/dashboard/PageContent";
import PeopleList from "@/components/dashboard/PeopleList";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { ChatRowSkeleton } from "@/components/ui/Skeleton";
import { pushOnce } from "@/lib/navigation";
import { trpc } from "@/lib/trpc-client";

export default function PeopleScreen() {
	const query = trpc.chat.getUserChats.useQuery();
	const chats = useChatStore((state) => state.chats);
	return (
		<PageContent
			title="People"
			description="The people you have conversations with."
			onRefresh={() => query.refetch()}
			action={
				<IconButton
					icon="person-add-outline"
					label="New message"
					filled
					tone="accent"
					onPress={() =>
						pushOnce("new-message", () => router.push("/new-message"))
					}
				/>
			}
		>
			{query.isPending && !chats.length ? (
				<View className="-mx-5">
					<ChatRowSkeleton rows={5} />
				</View>
			) : query.isError && !chats.length && !query.data?.length ? (
				<EmptyState icon="cloud-offline-outline" title="Couldn’t load people">
					<Button
						label="Try again"
						pending={query.isFetching}
						onPress={() => void query.refetch()}
					/>
				</EmptyState>
			) : (
				<PeopleList chats={chats.length ? chats : (query.data ?? [])} />
			)}
		</PageContent>
	);
}
