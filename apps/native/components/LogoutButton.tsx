import { useChatStore } from "@wave/state";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { authClient } from "@/lib/auth-client";
import { pusherClient } from "@/lib/pusher-client";
import { queryClient } from "@/lib/query-client";
import { toast } from "@/lib/toast";

export default function LogoutButton() {
	const [pending, setPending] = useState(false);
	const handleLogout = async () => {
		if (pending) return;
		setPending(true);
		try {
			const result = await authClient.signOut();
			if (result.error) {
				toast.error("Could not sign out. Please try again.");
				return;
			}
			pusherClient.disconnect();
			queryClient.clear();
			useChatStore.setState(useChatStore.getInitialState(), true);
		} catch {
			toast.error("Could not sign out. Please try again.");
		} finally {
			setPending(false);
		}
	};
	return (
		<Button
			label="Sign out"
			pendingLabel="Signing out…"
			variant="danger"
			pending={pending}
			onPress={() => void handleLogout()}
		/>
	);
}
