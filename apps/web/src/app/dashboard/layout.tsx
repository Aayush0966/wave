import type { Metadata } from "next";
import { Suspense } from "react";
import "@/index.css";
import PresenceHeartbeat from "@/components/dashboard/PresenceHeartbeat";
import Sidebar, { MobileNavigation } from "@/components/sidebar";
import { getServerSession } from "@/lib/trpc-server";

export const metadata: Metadata = {
	title: "wave",
	description: "wave",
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
		<div className="flex h-dvh w-full flex-col overflow-hidden bg-background-primary lg:flex-row lg:gap-3 lg:p-3">
			<Suspense fallback={null}>
				<PresenceGate />
			</Suspense>
			<Sidebar />
			<main className="flex min-h-0 min-w-0 flex-1 overflow-hidden bg-white lg:rounded-2xl dark:bg-background-secondary">
				{children}
			</main>
			<MobileNavigation />
		</div>
	);
}
