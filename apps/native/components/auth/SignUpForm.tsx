import { useForm } from "@tanstack/react-form";
import { router } from "expo-router";
import { useRef } from "react";
import { type TextInputInstance, View } from "react-native";
import z from "zod";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { TextField } from "@/components/ui/TextField";
import { authClient } from "@/lib/auth-client";
import { toast } from "@/lib/toast";

export default function SignUpForm() {
	const usernameRef = useRef<TextInputInstance>(null);
	const emailRef = useRef<TextInputInstance>(null);
	const passwordRef = useRef<TextInputInstance>(null);
	const form = useForm({
		defaultValues: {
			email: "",
			password: "",
			name: "",
			username: "",
		},
		onSubmit: async ({ value }) => {
			try {
				const { error } = await authClient.signUp.email({
					email: value.email.trim(),
					password: value.password,
					name: value.name.trim(),
					username: value.username.trim(),
				});
				if (error) {
					toast.error(
						error.message ||
							error.statusText ||
							"Could not create your account. Please try again.",
					);
					return;
				}
				toast.success("Account created");
			} catch {
				toast.error(
					"Couldn’t reach Wave. Check your connection and try again.",
				);
			}
		},
		validators: {
			onSubmit: z.object({
				name: z.string().min(2, "Name must be at least 2 characters"),
				username: z
					.string()
					.min(3, "Username must be at least 3 characters")
					.max(30, "Username must be at most 30 characters"),
				email: z.email("Invalid email address"),
				password: z.string().min(8, "Password must be at least 8 characters"),
			}),
		},
	});

	return (
		<View className="gap-5">
			<form.Field name="name">
				{(field) => (
					<TextField
						label="Name"
						placeholder="Your name"
						autoComplete="name"
						textContentType="name"
						returnKeyType="next"
						value={field.state.value}
						onBlur={field.handleBlur}
						onChangeText={field.handleChange}
						onSubmitEditing={() => usernameRef.current?.focus()}
						error={field.state.meta.errors[0]?.message}
					/>
				)}
			</form.Field>
			<form.Field name="username">
				{(field) => (
					<TextField
						ref={usernameRef}
						label="Username"
						placeholder="username"
						autoCapitalize="none"
						autoCorrect={false}
						autoComplete="username-new"
						textContentType="username"
						returnKeyType="next"
						value={field.state.value}
						onBlur={field.handleBlur}
						onChangeText={field.handleChange}
						onSubmitEditing={() => emailRef.current?.focus()}
						error={field.state.meta.errors[0]?.message}
					/>
				)}
			</form.Field>
			<form.Field name="email">
				{(field) => (
					<TextField
						ref={emailRef}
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
						autoComplete="new-password"
						textContentType="newPassword"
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
							label="Create account"
							pendingLabel="Creating account…"
							pending={state.isSubmitting}
							disabled={!state.canSubmit}
							onPress={() => void form.handleSubmit()}
						/>
					</View>
				)}
			</form.Subscribe>
			<View className="flex-row items-center justify-center gap-1">
				<Text variant="caption" tone="muted">
					Already have an account?
				</Text>
				<Button
					label="Sign in"
					variant="ghost"
					compact
					onPress={() => router.replace("/sign-in")}
				/>
			</View>
		</View>
	);
}
