import { isRunningInExpoGo } from "expo";
import { useState } from "react";
import { Linking, Platform, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { useNow } from "@/hooks/useNow";
import { shareLiveLocation, stopSharingLocation } from "@/lib/live-location";
import { trpc } from "@/lib/trpc-client";

export default function LiveLocationSheet({
	chatId,
	userId,
	name,
	onClose,
}: {
	chatId: string;
	userId: string;
	name: string;
	onClose: () => void;
}) {
	const nativeBuild = !isRunningInExpoGo();
	const status = trpc.location.status.useQuery(
		{ chatId },
		{
			enabled: nativeBuild,
			meta: { showErrorToast: false },
			refetchInterval: 10000,
			retry: false,
			gcTime: 0,
			staleTime: 0,
			refetchOnMount: "always",
		},
	);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const run = async (work: () => Promise<unknown>) => {
		setBusy(true);
		setError("");
		try {
			await work();
			await status.refetch();
		} catch (e) {
			setError(e instanceof Error ? e.message : "Please try again.");
		} finally {
			setBusy(false);
		}
	};
	const own = status.data?.own;
	const peer = status.data?.peer;
	const apiUnavailable =
		status.error?.data?.code === "NOT_FOUND" &&
		status.error.message.includes("No procedure found");
	const now = useNow(1000);
	const visiblePeer =
		peer &&
		!status.isError &&
		(!peer.expiresAt || Date.parse(peer.expiresAt) > now);
	return (
		<Sheet visible onClose={onClose} title="Live location">
			<View className="gap-3 p-2">
				{!nativeBuild ? (
					<Text>Live location requires an installed Wave build.</Text>
				) : apiUnavailable ? (
					<Text tone="danger" accessibilityRole="alert">
						This Wave server needs an update before you can share live location.
					</Text>
				) : status.isPending ? (
					<Text>Checking sharing status…</Text>
				) : status.isError ? (
					<>
						<Text tone="danger" accessibilityRole="alert">
							Couldn’t check live location. {status.error.message}
						</Text>
						<Button
							label="Retry sharing status"
							onPress={() => void status.refetch()}
						/>
					</>
				) : (
					<>
						{visiblePeer ? (
							<>
								<Text variant="heading">{name}’s last known location</Text>
								<Text variant="caption">
									Updated {new Date(peer.sampledAt).toLocaleString()} ·{" "}
									{peer.latitude.toFixed(5)}, {peer.longitude.toFixed(5)}
								</Text>
								<Button
									label="Open in Maps"
									variant="secondary"
									onPress={() => {
										const point = `${peer.latitude},${peer.longitude}`;
										void Linking.openURL(
											Platform.OS === "ios"
												? `https://maps.apple.com/?ll=${point}`
												: `https://www.google.com/maps/search/?api=1&query=${point}`,
										).catch(() => setError("Could not open Maps."));
									}}
								/>
							</>
						) : (
							<Text variant="caption">
								{name} hasn’t shared a location with you.
							</Text>
						)}
						{own ? (
							<Text>
								You’re sharing with {name}{" "}
								{own.expiresAt
									? `until ${new Date(own.expiresAt).toLocaleString()}`
									: "until you stop"}
								.
							</Text>
						) : (
							<>
								<Text>
									Share your location with {name}, including while Wave is in
									the background. You can stop here at any time.
								</Text>
								<Button
									disabled={busy}
									label="Share for one month"
									onPress={() =>
										void run(() => shareLiveLocation(userId, chatId, "month"))
									}
								/>
								<Button
									disabled={busy}
									label="Share until I stop"
									variant="secondary"
									onPress={() =>
										void run(() => shareLiveLocation(userId, chatId, "forever"))
									}
								/>
							</>
						)}
					</>
				)}
				{nativeBuild && !apiUnavailable && (own || status.isError) && (
					<Button
						disabled={busy}
						label="Stop sharing my location"
						variant="danger"
						onPress={() => void run(() => stopSharingLocation(userId, chatId))}
					/>
				)}
				{busy && <Text variant="caption">Updating location sharing…</Text>}
				{!!error && (
					<Text tone="danger" accessibilityRole="alert">
						{error}
					</Text>
				)}
			</View>
		</Sheet>
	);
}
