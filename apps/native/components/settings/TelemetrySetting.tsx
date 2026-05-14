import { useEffect, useState } from "react";
import { Switch, View } from "react-native";
import { Text } from "@/components/ui/Text";
import {
	initTelemetry,
	useTelemetry,
} from "@/lib/telemetry";
import { useTheme } from "@/lib/theme";

export default function TelemetrySetting() {
	const { colors } = useTheme();
	const autoSendEnabled = useTelemetry((state) => state.autoSendEnabled);
	const lastAutoSendAt = useTelemetry((state) => state.lastAutoSendAt);
	const loaded = useTelemetry((state) => state.loaded);
	const setAutoSendEnabled = useTelemetry((state) => state.setAutoSendEnabled);
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		void initTelemetry();
	}, []);
	const title = "Send error reports automatically";
	return (
		<View className="flex-row items-center justify-between gap-4">
			<View className="flex-1">
				<Text variant="heading">{title}</Text>
				<Text variant="caption" tone="muted" className="mt-0.5">
					When Wave crashes or hits an error, it sends the recent app
					logs to the server by itself, after the app has loaded.
					Turn it off to only send logs by hand from the App logs screen.
				</Text>
				<Text variant="caption" tone="muted" className="mt-0.5">
					{lastAutoSendAt
						? `Last automatic send: ${new Date(lastAutoSendAt).toLocaleString()}.`
						: "Nothing sent automatically yet."}
				</Text>
			</View>
			<Switch
				accessibilityLabel={title}
				value={autoSendEnabled}
				disabled={busy || !loaded}
				onValueChange={(next) => {
					setBusy(true);
					void setAutoSendEnabled(next).finally(() => setBusy(false));
				}}
				trackColor={{ true: colors.bubbleOwn, false: colors.raised }}
				thumbColor="#FFFFFF"
				ios_backgroundColor={colors.raised}
			/>
		</View>
	);
}
