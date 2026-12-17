"use client";
import { useForm } from "@tanstack/react-form";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import z from "zod";
import { authClient } from "@/lib/auth-client";
import Loader from "../loader";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

export default function SignInForm() {
	const router = useRouter();
	const { isPending } = authClient.useSession();

	const form = useForm({
		defaultValues: {
			email: "",
			password: "",
		},
		onSubmit: async ({ value }) => {
			try {
				await authClient.signIn.email(
					{
						email: value.email.trim(),
						password: value.password,
					},
					{
						onSuccess: () => {
							form.reset();
							router.push("/dashboard");
							router.refresh();
							toast.success("Sign in successful");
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
			} catch {
				toast.error(
					"Couldn't reach Wave. Check your connection and try again.",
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

	if (isPending) {
		return <Loader />;
	}

	return (
		<div className="w-full">
			<div className="mb-8 text-center">
				<h1 className="font-display text-5xl text-ink">Welcome back</h1>
				<p className="mt-1 text-muted-ink text-sm">
					Sign in to your account to continue
				</p>
			</div>

			<form
				onSubmit={(e) => {
					e.preventDefault();
					e.stopPropagation();
					form.handleSubmit();
				}}
				className="space-y-5"
			>
				<form.Field name="email">
					{(field) => (
						<div className="space-y-1.5">
							<Label
								htmlFor={field.name}
								className="font-medium text-ink text-sm"
							>
								Email
							</Label>
							<Input
								id={field.name}
								name={field.name}
								type="email"
								placeholder="you@example.com"
								value={field.state.value}
								onBlur={field.handleBlur}
								onChange={(e) => field.handleChange(e.target.value)}
								className="h-12 rounded-2xl border-line bg-card px-4 text-ink placeholder:text-muted-ink/70 focus-visible:border-gold-bright focus-visible:ring-gold-bright/25"
							/>
							{field.state.meta.errors.map((error) => (
								<p key={error?.message} className="text-destructive text-xs">
									{error?.message}
								</p>
							))}
						</div>
					)}
				</form.Field>

				<form.Field name="password">
					{(field) => (
						<div className="space-y-1.5">
							<Label
								htmlFor={field.name}
								className="font-medium text-ink text-sm"
							>
								Password
							</Label>
							<Input
								id={field.name}
								name={field.name}
								type="password"
								placeholder="••••••••"
								value={field.state.value}
								onBlur={field.handleBlur}
								onChange={(e) => field.handleChange(e.target.value)}
								className="h-12 rounded-2xl border-line bg-card px-4 text-ink placeholder:text-muted-ink/70 focus-visible:border-gold-bright focus-visible:ring-gold-bright/25"
							/>
							{field.state.meta.errors.map((error) => (
								<p key={error?.message} className="text-destructive text-xs">
									{error?.message}
								</p>
							))}
						</div>
					)}
				</form.Field>

				<form.Subscribe>
					{(state) => (
						<Button
							type="submit"
							className="hz-button mt-2 h-12 w-full cursor-pointer rounded-full font-medium"
							disabled={!state.canSubmit || state.isSubmitting}
						>
							{state.isSubmitting ? "Signing in..." : "Sign in"}
						</Button>
					)}
				</form.Subscribe>
			</form>

			<p className="mt-6 text-center text-muted-ink text-sm">
				Don&apos;t have an account?{" "}
				<button
					type="button"
					onClick={() => router.replace("/auth/signup")}
					className="cursor-pointer font-medium text-gold-ink underline-offset-4 hover:underline"
				>
					Sign up
				</button>
			</p>
		</div>
	);
}
