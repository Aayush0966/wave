import { Suspense } from "react";
import HorizonScene from "@/components/brand/HorizonScene";
import HomeGreeting from "@/components/dashboard/chat/HomeGreeting";
import { getServerSession } from "@/lib/trpc-server";

async function Greeting() {
	const session = await getServerSession();
	return <HomeGreeting name={session?.user.name ?? ""} />;
}

export default function DashboardPage() {
	return (
		<div className="hz-paper flex flex-1 items-center justify-center gap-8 overflow-y-auto p-8 xl:justify-between xl:px-16">
			<Suspense fallback={null}>
				<Greeting />
			</Suspense>
			<HorizonScene className="hidden h-[min(80%,40rem)] shrink-0 animate-rise xl:block" />
		</div>
	);
}
