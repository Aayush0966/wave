import { useEffect, useRef, useState } from "react";
import { Linking, Modal, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { describeError, logError } from "@/lib/logger";
import {
	checkForNativeUpdate,
	downloadAndInstallUpdate,
	getInstallPermission,
	openUnknownAppsSettings,
	UpdateDownloadError,
	useNativeUpdate,
} from "@/lib/native-update";

type Step =
	| "offer"
	| "checking"
	| "permission"
	| "downloading"
	| "installing"
	| "unavailable";

export default function NativeUpdatePrompt() {
	const offer = useNativeUpdate((state) => state.offer);
	const [step, setStep] = useState<Step>("offer");
	const [progress, setProgress] = useState<number | null>(null);
	const [error, setError] = useState("");
	const running = useRef(false);

	useEffect(() => {
		void checkForNativeUpdate();
	}, []);

	if (!offer) return null;

	const close = () => {
		useNativeUpdate.setState({ offer: null });
		setStep("offer");
		setError("");
	};

	const install = async () => {
		if (running.current) return;
		running.current = true;
		setError("");
		setStep("checking");
		try {
			let permission = await getInstallPermission();
			if (permission === "denied" && step === "permission") {
				await openUnknownAppsSettings();
				permission = await getInstallPermission();
			}
			if (permission !== "allowed") {
				setStep(permission === "denied" ? "permission" : "unavailable");
				return;
			}

			setProgress(null);
			setStep("downloading");
			const installed = await downloadAndInstallUpdate(offer, setProgress, () =>
				setStep("installing"),
			);
			if (installed) close();
			else {
				setError(
					"Android didn’t finish installing the update. You can try again.",
				);
				setStep("offer");
			}
		} catch (cause) {
			logError("updates", "Android update failed", describeError(cause));
			setError(
				cause instanceof UpdateDownloadError
					? cause.message
					: "Couldn’t complete the Android update. Try again or download it in your browser.",
			);
			setStep("offer");
		} finally {
			running.current = false;
		}
	};

	const pendingLabel =
		step === "checking"
			? "Checking install permission…"
			: step === "downloading"
				? `Downloading${progress === null ? "…" : ` ${progress}%`}`
				: step === "installing"
					? "Opening Android installer…"
					: undefined;
	const description =
		step === "permission"
			? "Turn on Allow from this source for Wave to install the update."
			: step === "unavailable" && !error
				? "This build lacks Android’s install permission. Install the next Wave APK from GitHub to enable in-app updates."
				: error;
	const dismiss = () => {
		if (!running.current) close();
	};

	return (
		<Modal transparent visible animationType="fade" onRequestClose={dismiss}>
			<View className="flex-1 items-center justify-center bg-black/50 px-6">
				<View
					className="w-full max-w-md gap-3 rounded-xl border border-border bg-surface p-5"
					accessibilityViewIsModal
				>
					<Text variant="title" accessibilityRole="header">
						Update available — Wave v{offer.version}
					</Text>
					{!!description && (
						<Text
							variant="caption"
							tone={error ? "danger" : "muted"}
							accessibilityLiveRegion="polite"
						>
							{description}
						</Text>
					)}
					{step === "downloading" && progress !== null && (
						<View
							className="h-2 overflow-hidden rounded-full bg-raised"
							accessibilityRole="progressbar"
							accessibilityValue={{ min: 0, max: 100, now: progress }}
						>
							<View
								className="h-full rounded-full bg-accent"
								style={{ width: `${progress}%` }}
							/>
						</View>
					)}
					{step !== "unavailable" && (
						<Button
							label={
								step === "permission" ? "Open Android settings" : "Update now"
							}
							pending={!!pendingLabel}
							pendingLabel={pendingLabel}
							onPress={() => void install()}
						/>
					)}
					{(step === "unavailable" || error) && (
						<Button
							label="Download in browser"
							variant="secondary"
							onPress={() => {
								void Linking.openURL(offer.apkUrl).catch((cause: unknown) => {
									logError(
										"updates",
										"Could not open APK link",
										describeError(cause),
									);
									setError("Couldn’t open the download link. Try again.");
								});
							}}
						/>
					)}
					<Button
						label="Later"
						variant="secondary"
						disabled={!!pendingLabel}
						onPress={dismiss}
					/>
				</View>
			</View>
		</Modal>
	);
}
