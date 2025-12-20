import { AuthScreen } from "@/components/auth/AuthScreen";
import SignUpForm from "@/components/auth/SignUpForm";

export default function SignUpScreen() {
	return (
		<AuthScreen
			title="Create an account"
			description="Pick a username so friends can find you."
		>
			<SignUpForm />
		</AuthScreen>
	);
}
