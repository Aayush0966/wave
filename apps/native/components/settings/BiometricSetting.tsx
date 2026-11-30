import { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { TextField } from "@/components/ui/TextField";
import { authClient } from "@/lib/auth-client";
import {
	type BiometricAccount,
	canUseBiometrics,
	enrollBiometrics,
	getBiometricAccount,
	removeBiometrics,
	supportsBiometricSignIn,
} from "@/lib/biometric-sign-in";
import { toast } from "@/lib/toast";

export default function BiometricSetting() {
	const { data: session } = authClient.useSession();
	const [account, setAccount] = useState<BiometricAccount | null | undefined>(
		undefined,
	);
	const [loadFailed, setLoadFailed] = useState(false);
	const [settingUp, setSettingUp] = useState(false);
	const [password, setPassword] = useState("");
	const [passwordError, setPasswordError] = useState<string>();
	const [busy, setBusy] = useState(false);
	const changing = useRef(false);

	useEffect(() => {
		if (supportsBiometricSignIn) {
			void getBiometricAccount().then(setAccount, () => setLoadFailed(true));
		}
	}, []);

	const changeBiometricSignIn = async () => {
		if (changing.current || account === undefined || !session) return;
		changing.current = true;
		setBusy(true);
		Keyboard.dismiss();
		try {
			if (account) {
				await removeBiometrics(account);
				setAccount(null);
				toast.success("Biometric sign-in turned off");
				return;
			}

			const result = await enrollBiometrics(session.user, password);
			if (result.status === "invalid-password") {
				setPasswordError("Enter your current password.");
			} else if (result.status === "enabled") {
				setAccount(result.account);
				setSettingUp(false);
				toast.success("Biometric sign-in turned on");
			}
			setPassword("");
		} catch {
			toast.error(
				account
					? "Could not turn off biometric sign-in"
					: "Could not set up biometric sign-in",
				{
					description: "Please try again.",
				},
			);
		} finally {
			changing.current = false;
			setBusy(false);
		}
	};

	if (!supportsBiometricSignIn) {
		if (Platform.OS !== "ios") return null;
		return (
			<View className="mt-3 gap-1">
				<Text variant="heading">Biometric sign-in</Text>
				<Text variant="caption" tone="muted">
					Use a Wave app build on your iPhone or iPad to set up biometric
					sign-in.
				</Text>
			</View>
		);
	}

	return (
		<View className="mt-3 gap-3">
			<View className="gap-1">
				<Text variant="heading">Biometric sign-in</Text>
				<Text variant="caption" tone="muted">
					{account
						? `Enabled for ${account.email} on this device.`
						: "Use your fingerprint or face to sign in to Wave on this device."}
				</Text>
			</View>
			{loadFailed && (
				<Text variant="caption" tone="danger" accessibilityRole="alert">
					Could not load biometric sign-in settings.
				</Text>
			)}
			{account && (
				<Button
					label="Turn off biometric sign-in"
					pendingLabel="Turning off…"
					variant="secondary"
					pending={busy}
					onPress={() => void changeBiometricSignIn()}
				/>
			)}
			{account === null && !settingUp && (
				<Button
					label="Set up biometric sign-in"
					variant="secondary"
					onPress={() => {
						if (canUseBiometrics()) {
							setSettingUp(true);
						} else {
							toast.error("Biometrics unavailable", {
								description:
									"Set up a fingerprint or face in your device settings, then try again.",
							});
						}
					}}
				/>
			)}
			{settingUp && (
				<>
					<TextField
						label="Confirm your password"
						secureTextEntry
						autoComplete="current-password"
						textContentType="password"
						value={password}
						error={passwordError}
						editable={!busy}
						returnKeyType="go"
						onChangeText={(value) => {
							setPassword(value);
							setPasswordError(undefined);
						}}
						onSubmitEditing={() => {
							if (password) void changeBiometricSignIn();
						}}
					/>
					<Button
						label="Enable biometric sign-in"
						pendingLabel="Setting up…"
						pending={busy}
						disabled={!password}
						onPress={() => void changeBiometricSignIn()}
					/>
					<Button
						label="Cancel"
						variant="ghost"
						compact
						disabled={busy}
						onPress={() => {
							setPassword("");
							setPasswordError(undefined);
							setSettingUp(false);
						}}
					/>
				</>
			)}
		</View>
	);
}
