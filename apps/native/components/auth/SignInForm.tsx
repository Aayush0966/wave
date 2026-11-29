import { useForm } from "@tanstack/react-form";
import { router } from "expo-router";
import { useRef } from "react";
import { type TextInput, View } from "react-native";
import z from "zod";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { TextField } from "@/components/ui/TextField";
import { authClient } from "@/lib/auth-client";
import { queryClient } from "@/lib/query-client";
import { toast } from "@/lib/toast";

export default function SignInForm() {
	const passwordRef = useRef<TextInput>(null);
	const form = useForm({
		defaultValues: {
			email: "",
			password: "",
		},
		onSubmit: async ({ value }) => {
			await authClient.signIn.email(
				{
					email: value.email.trim(),
					password: value.password,
				},
				{
					onSuccess: () => {
						form.reset();
						void queryClient.invalidateQueries();
					},
					onError: (error) => {
						toast.error(
							error.error.message ||
								error.error.statusText ||
								"Could not sign in. Please try again.",
						);
					},
				},
			);
		},
		validators: {
			onSubmit: z.object({
				email: z.email("Invalid email address"),
				password: z.string().min(8, "Password must be at least 8 characters"),
			}),
		},
	});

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
					<View className="mt-2">
						<Button
							label="Sign in"
							pendingLabel="Signing in…"
							pending={state.isSubmitting}
							disabled={!state.canSubmit}
							onPress={() => void form.handleSubmit()}
						/>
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
					onPress={() => router.replace("/sign-up")}
				/>
			</View>
		</View>
	);
}
