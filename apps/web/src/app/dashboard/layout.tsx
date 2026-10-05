import type { Metadata } from "next";
import { Suspense } from "react";
import "@/index.css";
import CommandPalette from "@/components/dashboard/CommandPalette";
import PresenceHeartbeat from "@/components/dashboard/PresenceHeartbeat";
import Sidebar, { MobileNavigation } from "@/components/sidebar";
import { getServerSession } from "@/lib/trpc-server";

export const metadata: Metadata = {
	title: "WAVE",
	description:
		"Messages, voice notes and photos with the people you care about.",
};

async function PresenceGate() {
	const session = await getServerSession();
	return session ? <PresenceHeartbeat userId={session.user.id} /> : null;
}

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<div className="flex h-dvh w-full flex-col overflow-hidden bg-bg text-ink lg:flex-row lg:gap-3 lg:p-3">
			<Suspense fallback={null}>
				<PresenceGate />
			</Suspense>
			<Sidebar />
			<main className="flex min-h-0 min-w-0 flex-1 overflow-hidden bg-surface lg:rounded-[28px] lg:border lg:border-line">
				{children}
			</main>
			<MobileNavigation />
			<CommandPalette />
		</div>
	);
}
