import { useForm } from "@tanstack/react-form";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Keyboard, type TextInputInstance, View } from "react-native";
import z from "zod";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { TextField } from "@/components/ui/TextField";
import { authClient } from "@/lib/auth-client";
import {
	type BiometricAccount,
	getBiometricAccount,
	signInWithBiometrics,
} from "@/lib/biometric-sign-in";
import { queryClient } from "@/lib/query-client";
import { toast } from "@/lib/toast";

export default function SignInForm() {
	const passwordRef = useRef<TextInputInstance>(null);
	const [biometricAccount, setBiometricAccount] =
		useState<BiometricAccount | null>(null);
	const [biometricPending, setBiometricPending] = useState(false);
	const biometricInProgress = useRef(false);
	useEffect(() => {
		void getBiometricAccount().then(setBiometricAccount, () => {});
	}, []);

	const form = useForm({
		defaultValues: {
			email: "",
			password: "",
		},
		onSubmit: async ({ value }) => {
			if (biometricInProgress.current) return;
			try {
				const { error } = await authClient.signIn.email({
					email: value.email.trim(),
					password: value.password,
				});
				if (error) {
					toast.error(
						error.message ||
							error.statusText ||
							"Could not sign in. Please try again.",
					);
					return;
				}
				form.reset();
				void queryClient.invalidateQueries();
			} catch {
				toast.error(
					"Couldn’t reach Wave. Check your connection and try again.",
				);
			}
		},
		validators: {
			onSubmit: z.object({
				email: z.email("Invalid email address"),
				password: z.string().min(8, "Password must be at least 8 characters"),
			}),
		},
	});

	const handleBiometricSignIn = async () => {
		if (
			!biometricAccount ||
			biometricInProgress.current ||
			form.state.isSubmitting
		)
			return;
		biometricInProgress.current = true;
		setBiometricPending(true);
		Keyboard.dismiss();
		try {
			const result = await signInWithBiometrics(biometricAccount);
			if (result === "signed-in") {
				void queryClient.invalidateQueries();
			} else if (result === "invalid") {
				setBiometricAccount(null);
				toast.error("Biometric sign-in needs setup", {
					description:
						"Sign in with your password and set it up again in Settings.",
				});
			} else if (result === "unavailable") {
				toast.error("Biometrics unavailable", {
					description: "Try again or sign in with your password.",
				});
			} else if (result === "unreachable") {
				toast.error("Couldn’t reach Wave", {
					description: "Check your connection and server, then try again.",
				});
			}
		} catch (error) {
			toast.error("Could not sign in with biometrics", {
				description:
					error instanceof Error && error.message
						? error.message
						: "Try again or sign in with your password.",
			});
		} finally {
			biometricInProgress.current = false;
			setBiometricPending(false);
		}
	};

	return (
		<View className="gap-5">
			<form.Field name="email">
				{(field) => (
					<TextField
						label="Email"
						placeholder="email@example.com"
						autoCapitalize="none"
						autoComplete="email"
						keyboardType="email-address"
						textContentType="emailAddress"
						returnKeyType="next"
						value={field.state.value}
						onBlur={field.handleBlur}
						onChangeText={field.handleChange}
						onSubmitEditing={() => passwordRef.current?.focus()}
						error={field.state.meta.errors[0]?.message}
					/>
				)}
			</form.Field>
			<form.Field name="password">
				{(field) => (
					<TextField
						ref={passwordRef}
						label="Password"
						placeholder="At least 8 characters"
						secureTextEntry
						passwordToggle
						autoComplete="current-password"
						textContentType="password"
						returnKeyType="go"
						value={field.state.value}
						onBlur={field.handleBlur}
						onChangeText={field.handleChange}
						onSubmitEditing={() => void form.handleSubmit()}
						error={field.state.meta.errors[0]?.message}
					/>
				)}
			</form.Field>
			<form.Subscribe>
				{(state) => (
					<View className="mt-2 gap-2">
						<Button
							label="Sign in"
							pendingLabel="Signing in…"
							pending={state.isSubmitting}
							disabled={!state.canSubmit || biometricPending}
							onPress={() => void form.handleSubmit()}
						/>
						{biometricAccount && (
							<>
								<Button
									label="Sign in with biometrics"
									pendingLabel="Signing in…"
									variant="secondary"
									pending={biometricPending}
									disabled={state.isSubmitting}
									onPress={() => void handleBiometricSignIn()}
								/>
								<Text variant="caption" tone="muted" className="text-center">
									{biometricAccount.email}
								</Text>
							</>
						)}
					</View>
				)}
			</form.Subscribe>
			<View className="flex-row items-center justify-center gap-1">
				<Text variant="caption" tone="muted">
					Don't have an account?
				</Text>
				<Button
					label="Sign up"
					variant="ghost"
					compact
					disabled={biometricPending}
					onPress={() => router.replace("/sign-up")}
				/>
			</View>
		</View>
	);
}
