"use client";
import {
	BarChart3,
	Command,
	MessageCircle,
	Settings,
	UserRound,
	UsersRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import WaveMark from "./brand/WaveMark";
import { openCommandPalette } from "./dashboard/CommandPalette";
import LogoutButton from "./LogoutButton";
import ThemeToggle from "./ThemeToggle";

const items = [
	{ label: "Chats", icon: MessageCircle, route: "/dashboard/chat" },
	{ label: "People", icon: UsersRound, route: "/dashboard/friends" },
	{ label: "Profile", icon: UserRound, route: "/dashboard/profile" },
	{ label: "Activity", icon: BarChart3, route: "/dashboard/reports" },
	{ label: "Settings", icon: Settings, route: "/dashboard/settings" },
] as const;

function NavigationLinks({
	mobile = false,
	pathname = "",
}: {
	mobile?: boolean;
	pathname?: string;
}) {
	const index = items.findIndex(
		({ route }) => pathname === route || pathname.startsWith(`${route}/`),
	);
	return (
		<div
			className={
				mobile ? "relative flex w-full" : "relative flex flex-col gap-2"
			}
		>
			{index >= 0 && (
				<span
					aria-hidden="true"
					className="hz-own absolute rounded-2xl shadow-soft transition-transform duration-500 ease-[cubic-bezier(0.34,1.3,0.64,1)]"
					style={
						mobile
							? {
									top: 4,
									bottom: 4,
									left: 0,
									width: `${100 / items.length}%`,
									transform: `translateX(${index * 100}%)`,
								}
							: {
									top: 0,
									left: 0,
									width: "4rem",
									height: "3.75rem",
									transform: `translateY(${index * 4.25}rem)`,
								}
					}
				/>
			)}
			{items.map(({ route, label, icon: Icon }, i) => (
				<Link
					key={route}
					href={route}
					aria-current={i === index ? "page" : undefined}
					className={`relative flex flex-col items-center justify-center gap-1 rounded-2xl outline-none transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-gold-bright ${mobile ? "min-w-0 flex-1 py-2.5" : "h-15 w-16"} ${i === index ? "text-own-text" : "text-muted-ink hover:bg-raised hover:text-ink"}`}
				>
					<Icon size={mobile ? 20 : 21} aria-hidden="true" />
					<span className="text-[10px]">{label}</span>
				</Link>
			))}
		</div>
	);
}
function ActiveNavigationLinks({ mobile = false }: { mobile?: boolean }) {
	const pathname = usePathname();
	return <NavigationLinks mobile={mobile} pathname={pathname} />;
}

export default function Sidebar() {
	return (
		<aside className="hidden h-full w-20 shrink-0 flex-col items-center rounded-[28px] border border-line bg-surface py-5 lg:flex">
			<Link
				href="/dashboard/chat"
				aria-label="Wave messages"
				className="mb-7 rounded-lg text-ink outline-none transition-transform duration-500 hover:-rotate-6 hover:scale-110 focus-visible:ring-2 focus-visible:ring-gold-bright"
			>
				<WaveMark className="w-12" />
			</Link>
			<nav aria-label="Main navigation">
				<Suspense fallback={<NavigationLinks />}>
					<ActiveNavigationLinks />
				</Suspense>
			</nav>
			<div className="mt-auto flex flex-col items-center gap-1 pt-4">
				<button
					type="button"
					aria-label="Open command menu"
					title="Search and jump (Ctrl/⌘ K)"
					onClick={openCommandPalette}
					className="flex size-11 items-center justify-center rounded-2xl text-muted-ink outline-none transition-colors hover:bg-raised hover:text-ink focus-visible:ring-2 focus-visible:ring-gold-bright"
				>
					<Command size={19} aria-hidden="true" />
				</button>
				<ThemeToggle />
				<LogoutButton />
			</div>
		</aside>
	);
}
export function MobileNavigation() {
	return (
		<nav
			aria-label="Main navigation"
			className="flex shrink-0 items-center border-line border-t bg-surface px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
		>
			<Suspense fallback={<NavigationLinks mobile />}>
				<ActiveNavigationLinks mobile />
			</Suspense>
		</nav>
	);
}
