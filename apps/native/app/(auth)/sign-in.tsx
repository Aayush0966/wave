import { AuthScreen } from "@/components/auth/AuthScreen";
import SignInForm from "@/components/auth/SignInForm";

export default function SignInScreen() {
	return (
		<AuthScreen
			title="Welcome back"
			description="Sign in to pick up your conversations."
		>
			<SignInForm />
		</AuthScreen>
	);
}
