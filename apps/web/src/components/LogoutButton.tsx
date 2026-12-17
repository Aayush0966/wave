"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useChatStore } from "@wave/state";
import { LogOut } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { pusherClient } from "@/lib/pusher-client";

export default function LogoutButton({
	variant = "rail",
}: {
	variant?: "rail" | "row";
}) {
	const queryClient = useQueryClient();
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
			window.location.assign("/auth/signin");
		} catch {
			toast.error("Could not sign out. Please try again.");
		} finally {
			setPending(false);
		}
	};
	return (
		<button
			type="button"
			disabled={pending}
			onClick={handleLogout}
			className={`flex cursor-pointer items-center justify-center rounded-2xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold-bright disabled:opacity-50 ${variant === "rail" ? "flex-col gap-1 px-2 py-2 text-muted-ink hover:bg-raised hover:text-terra" : "gap-2 px-4 py-2 text-sm text-terra hover:bg-terra/10"}`}
		>
			<LogOut size={variant === "rail" ? 21 : 16} />
			<span className={variant === "rail" ? "text-[10px]" : ""}>
				{pending ? "Signing out…" : "Sign out"}
			</span>
		</button>
	);
}
