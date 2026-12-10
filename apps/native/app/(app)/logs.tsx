import * as Clipboard from "expo-clipboard";
import { useMemo, useState } from "react";
import { Alert, FlatList, Pressable, View } from "react-native";
import { ModalHeader } from "@/components/modal/ModalHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Text } from "@/components/ui/Text";
import { authClient } from "@/lib/auth-client";
import {
	clearLogs,
	formatLogsText,
	type LogEntry,
	type LogLevel,
	logError,
	logInfo,
	uploadLogs,
	useLogStore,
} from "@/lib/logger";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";

type Filter = "all" | LogLevel;

const levelTone = {
	info: "muted",
	warn: "accent",
	error: "danger",
} as const;

function LogRow({ entry }: { entry: LogEntry }) {
	const time = new Date(entry.ts).toLocaleTimeString([], { hour12: false });
	return (
		<View className="border-border border-b-hairline px-5 py-2.5">
			<View className="flex-row items-baseline gap-2">
				<Text variant="meta" tone="subtle">
					{time}
				</Text>
				<Text variant="meta" tone={levelTone[entry.level]}>
					{entry.level.toUpperCase()}
				</Text>
				<Text variant="meta" tone="muted">
					[{entry.tag}]
				</Text>
			</View>
			<Text variant="caption" className="mt-0.5">
				{entry.message}
			</Text>
			{entry.details ? (
				<Text
					variant="caption"
					tone="muted"
					numberOfLines={4}
					className="mt-0.5"
				>
					{entry.details}
				</Text>
			) : null}
		</View>
	);
}

export default function LogsScreen() {
	const entries = useLogStore((state) => state.entries);
	const { colors } = useTheme();
	const userId = authClient.useSession().data?.user.id ?? null;
	const [filter, setFilter] = useState<Filter>("all");
	const [sending, setSending] = useState(false);
	const [copying, setCopying] = useState(false);

	const counts = useMemo(
		() => ({
			all: entries.length,
			info: entries.filter((entry) => entry.level === "info").length,
			warn: entries.filter((entry) => entry.level === "warn").length,
			error: entries.filter((entry) => entry.level === "error").length,
		}),
		[entries],
	);
	const shown = useMemo(() => {
		const list =
			filter === "all"
				? entries
				: entries.filter((entry) => entry.level === filter);
		return [...list].reverse(); // Newest first.
	}, [entries, filter]);

	const copyAll = async () => {
		if (copying || entries.length === 0) return;
		setCopying(true);
		try {
			await Clipboard.setStringAsync(formatLogsText(entries));
			toast.success("Logs copied to the clipboard.");
		} catch {
			toast.error("Could not copy the logs.");
		} finally {
			setCopying(false);
		}
	};

	const sendToServer = async () => {
		if (sending || entries.length === 0) return;
		setSending(true);
		try {
			const result = await uploadLogs(userId);
			if (result.ok) {
				logInfo("logs", result.message);
				toast.success(result.message);
			} else {
				logError("logs", "Sending logs failed", result.message);
				toast.error("Could not send the logs.", {
					description: result.message,
				});
			}
		} finally {
			setSending(false);
		}
	};

	const clear = () => {
		if (entries.length === 0) return;
		Alert.alert(
			"Clear app logs?",
			"This deletes the logs stored on this device. They cannot be recovered.",
			[
				{ text: "Cancel", style: "cancel" },
				{
					text: "Clear",
					style: "destructive",
					onPress: () => {
						void clearLogs().then(() => {
							logInfo("logs", "Log store cleared by the user.");
							toast("App logs cleared.");
						});
					},
				},
			],
		);
	};

	const filters: { key: Filter; label: string }[] = [
		{ key: "all", label: `All (${counts.all})` },
		{ key: "error", label: `Errors (${counts.error})` },
		{ key: "warn", label: `Warnings (${counts.warn})` },
		{ key: "info", label: `Info (${counts.info})` },
	];

	return (
		<View className="flex-1 bg-background">
			<ModalHeader title="App logs" />
			<View className="px-5 pt-3 pb-2">
				<Text variant="caption" tone="muted">
					Everything Wave does from startup, newest first. The last 1,000
					entries are kept on this device.
				</Text>
				<View className="mt-3 flex-row flex-wrap gap-2">
					{filters.map(({ key, label }) => {
						const active = filter === key;
						return (
							<Pressable
								key={key}
								accessibilityRole="button"
								accessibilityState={{ selected: active }}
								onPress={() => setFilter(key)}
								style={{
									backgroundColor: active ? colors.accent : colors.raised,
								}}
								className="rounded-full px-3 py-1.5"
							>
								<Text variant="meta" tone={active ? "onAccent" : "default"}>
									{label}
								</Text>
							</Pressable>
						);
					})}
				</View>
				<View className="mt-3 flex-row gap-2">
					<View className="flex-1">
						<Button
							label="Copy all"
							variant="secondary"
							compact
							pending={copying}
							pendingLabel="Copying…"
							disabled={entries.length === 0}
							onPress={() => void copyAll()}
						/>
					</View>
					<View className="flex-1">
						<Button
							label="Send to server"
							variant="secondary"
							compact
							pending={sending}
							pendingLabel="Sending…"
							disabled={entries.length === 0}
							onPress={() => void sendToServer()}
						/>
					</View>
					<View className="flex-1">
						<Button
							label="Clear"
							variant="danger"
							compact
							disabled={entries.length === 0}
							onPress={clear}
						/>
					</View>
				</View>
			</View>
			<FlatList
				data={shown}
				keyExtractor={(item) => String(item.id)}
				renderItem={({ item }) => <LogRow entry={item} />}
				ListEmptyComponent={
					<EmptyState
						icon="list"
						title="No logs yet"
						description="Wave records what it does from startup. Come back after using the app for a bit."
					/>
				}
			/>
		</View>
	);
}
