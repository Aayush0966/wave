import { knockDurationMs, knockPatterns } from "@wave/db/schemas/chat-play";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, Switch, Vibration, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { enableNotifications, usePushStatus } from "@/hooks/useMobileServices";
import { useNow } from "@/hooks/useNow";
import { describeError, logError, logInfo } from "@/lib/logger";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

export default function SecretKnockSheet({
	chatId,
	peerName,
	onClose,
}: {
	chatId: string;
	peerName: string;
	onClose: () => void;
}) {
	const { colors } = useTheme();
	const pushStatus = usePushStatus((state) => state.status);
	const now = useNow(1000);
	const [pattern, setPattern] = useState<keyof typeof knockPatterns>("soft");
	const [buzzing, setBuzzing] = useState(false);
	const buzzTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const buzz = (choice: keyof typeof knockPatterns) => {
		Vibration.cancel();
		Vibration.vibrate(knockPatterns[choice].timings);
		clearTimeout(buzzTimer.current);
		const duration = knockDurationMs(choice);
		// Only long patterns need a stop button.
		if (duration < 2000) return;
		setBuzzing(true);
		buzzTimer.current = setTimeout(() => setBuzzing(false), duration);
	};
	const stopBuzz = () => {
		Vibration.cancel();
		clearTimeout(buzzTimer.current);
		setBuzzing(false);
	};
	useEffect(() => () => clearTimeout(buzzTimer.current), []);
	const utils = trpc.useUtils();
	const input = { chatId };
	const settings = trpc.play.knocks.useQuery(input, {
		refetchInterval: 10_000,
		meta: { showErrorToast: false },
	});
	const allow = trpc.play.allowKnocks.useMutation({
		onSuccess: (_result, { allowed }) =>
			utils.play.knocks.setData(
				input,
				(current) => current && { ...current, allowed },
			),
		onError: (error) => toast.error(error.message),
	});
	const knock = trpc.play.knock.useMutation({
		onSuccess: ({ nextKnockAt }, { pattern: sent }) => {
			// TEMP-DIAG (Dec 2026): knock tracing. Remove once delivery is proven.
			logInfo("knock", `Sent ${sent} knock`, `chat ${chatId}`);
			// The long rumble shakes both phones together.
			if (sent === "rumble") buzz(sent);
			utils.play.knocks.setData(
				input,
				(current) => current && { ...current, nextKnockAt },
			);
			toast.success("Knock sent");
		},
		onSettled: () => void utils.play.knocks.invalidate(input),
		onError: (error, { pattern: tried }) => {
			logError(
				"knock",
				"Send failed",
				`${tried} · ${describeError(error)} · chat ${chatId}`,
			);
			toast.error(error.message);
		},
	});
	const remaining = Math.max(
		0,
		Math.ceil(((settings.data?.nextKnockAt ?? 0) - now) / 1000),
	);
	const timer = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;

	return (
		<Sheet visible title="Secret Knock" onClose={onClose}>
			<View className="gap-4 px-2 pb-2">
				<Text variant="heading">Send a little buzz</Text>
				<Text variant="caption" tone="muted">
					Let {peerName} know you’re here. Each person chooses whether to
					receive knocks in this chat. Your phone’s notification settings apply.
				</Text>
				{pushStatus === "permission-required" && (
					<Button
						label="Enable Wave notifications"
						variant="secondary"
						compact
						onPress={() =>
							void enableNotifications().catch(() =>
								toast.error("Couldn’t open notification settings."),
							)
						}
					/>
				)}
				<View className="flex-row items-center justify-between gap-3 rounded-xl bg-raised p-3">
					<Text variant="label" className="flex-1">
						Let {peerName} knock
					</Text>
					<Switch
						accessibilityLabel={`Let ${peerName} knock`}
						disabled={!settings.data || allow.isPending}
						value={settings.data?.allowed ?? false}
						onValueChange={(allowed) => allow.mutate({ chatId, allowed })}
						trackColor={{ true: colors.accent }}
					/>
				</View>
				<View className="flex-row flex-wrap gap-2">
					{(Object.keys(knockPatterns) as (keyof typeof knockPatterns)[]).map(
						(choice) => (
							<Pressable
								key={choice}
								accessibilityRole="radio"
								accessibilityState={{ selected: pattern === choice }}
								className={`min-h-11 justify-center rounded-full px-3 ${pattern === choice ? "bg-accent-soft" : "bg-raised"}`}
								onPress={() => setPattern(choice)}
							>
								<Text
									variant="label"
									tone={pattern === choice ? "accent" : "muted"}
								>
									{knockPatterns[choice].name}
								</Text>
							</Pressable>
						),
					)}
				</View>
				{pattern === "rumble" && (
					<Text variant="caption" tone="muted">
						Builds from gentle pulses to a nonstop rumble for a whole minute —
						on both phones.
					</Text>
				)}
				{buzzing ? (
					<Button
						label="Stop vibrating"
						variant="secondary"
						compact
						onPress={stopBuzz}
					/>
				) : (
					Platform.OS === "android" && (
						<Button
							label="Preview vibration on this phone"
							variant="ghost"
							compact
							onPress={() => buzz(pattern)}
						/>
					)
				)}
				{settings.isError ? (
					<Button
						label="Retry loading knocks"
						variant="secondary"
						onPress={() => void settings.refetch()}
					/>
				) : (
					<>
						{settings.data && !settings.data.peerAllows && (
							<Text variant="caption" tone="muted">
								{peerName} can enable knocks from their chat settings.
							</Text>
						)}
						<Button
							label={remaining ? `Knock again in ${timer}` : "Send knock"}
							disabled={!settings.data?.peerAllows || remaining > 0}
							pending={knock.isPending}
							onPress={() => knock.mutate({ chatId, pattern })}
						/>
					</>
				)}
			</View>
		</Sheet>
	);
}
