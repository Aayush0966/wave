import AuthShell from "@/components/auth/AuthShell";
import SignUpForm from "@/components/auth/sign-up-form";

export default function SignUpPage() {
	return (
		<AuthShell line="Every conversation" accent="starts somewhere.">
			<SignUpForm />
		</AuthShell>
	);
}
