import AuthShell from "@/components/auth/AuthShell";
import SignInForm from "@/components/auth/sign-in-form";

export default function SignInPage() {
	return (
		<AuthShell line="The tide brought" accent="you back.">
			<SignInForm />
		</AuthShell>
	);
}
