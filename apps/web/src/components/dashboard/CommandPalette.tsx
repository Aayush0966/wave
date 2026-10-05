"use client";
import { useChatStore } from "@wave/state";
import {
	BarChart3,
	CornerDownLeft,
	MessageCircle,
	Moon,
	Search,
	Settings,
	UserRound,
	UsersRound,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { switchTheme } from "@/components/ThemeToggle";
import { useTheme } from "@/components/theme-provider";
import { trpc } from "@/lib/trpc-client";
import PersonAvatar from "./PersonAvatar";

const EVENT = "wave:command-palette";

export function openCommandPalette() {
	window.dispatchEvent(new Event(EVENT));
}

const pages = [
	{ label: "Chats", icon: MessageCircle, route: "/dashboard/chat" },
	{ label: "People", icon: UsersRound, route: "/dashboard/friends" },
	{ label: "Profile", icon: UserRound, route: "/dashboard/profile" },
	{ label: "Activity", icon: BarChart3, route: "/dashboard/reports" },
	{ label: "Settings", icon: Settings, route: "/dashboard/settings" },
] as const;

export default function CommandPalette() {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState(0);
	const router = useRouter();
	const { setTheme } = useTheme();
	const stored = useChatStore((state) => state.chats);
	const fetched = trpc.chat.getUserChats.useQuery(undefined, {
		enabled: open && !stored.length,
	});
	const chats = stored.length ? stored : (fetched.data ?? []);

	useEffect(() => {
		const show = () => setOpen(true);
		const onKey = (event: KeyboardEvent) => {
			if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
				event.preventDefault();
				setOpen((value) => !value);
			}
		};
		window.addEventListener(EVENT, show);
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener(EVENT, show);
			window.removeEventListener("keydown", onKey);
		};
	}, []);

	const term = query.trim().toLocaleLowerCase();
	const match = (value: string) =>
		!term || value.toLocaleLowerCase().includes(term);
	const items = [
		...chats
			.filter((chat) => match(chat.title || chat.name || ""))
			.slice(0, 6)
			.map((chat) => ({
				key: chat.id,
				label: chat.title || chat.name || "Conversation",
				hint: "Conversation",
				media: (
					<PersonAvatar
						name={chat.title || chat.name || "?"}
						image={chat.image}
						className="size-9"
					/>
				),
				run: () => router.push(`/dashboard/chat/${chat.id}`),
			})),
		...pages
			.filter((page) => match(page.label))
			.map(({ label, icon: Icon, route }) => ({
				key: route as string,
				label,
				hint: "Go to",
				media: (
					<span className="flex size-9 items-center justify-center rounded-full bg-raised text-gold-ink">
						<Icon size={17} />
					</span>
				),
				run: () => router.push(route),
			})),
		...(match("switch theme light dark mode")
			? [
					{
						key: "theme",
						label: "Switch light / dark",
						hint: "Action",
						media: (
							<span className="flex size-9 items-center justify-center rounded-full bg-raised text-gold-ink">
								<Moon size={17} />
							</span>
						),
						run: () =>
							switchTheme(
								document.documentElement.classList.contains("dark")
									? "light"
									: "dark",
								setTheme,
							),
					},
				]
			: []),
	];
	const current = Math.min(selected, Math.max(0, items.length - 1));
	const close = () => {
		setOpen(false);
		setQuery("");
		setSelected(0);
	};

	return (
		<Dialog.Root
			open={open}
			onOpenChange={(value) => (value ? setOpen(true) : close())}
		>
			<Dialog.Portal>
				<Dialog.Overlay className="fade-in fixed inset-0 z-50 animate-in bg-black/35 backdrop-blur-sm duration-200" />
				<Dialog.Content
					aria-describedby={undefined}
					className="fade-in zoom-in-95 slide-in-from-top-4 fixed inset-x-3 top-[14dvh] z-50 mx-auto max-w-lg animate-in overflow-hidden rounded-[28px] border border-line bg-surface text-ink shadow-float outline-none duration-300"
				>
					<Dialog.Title className="sr-only">Search and jump</Dialog.Title>
					<div className="flex items-center gap-3 border-line border-b px-5">
						<Search size={18} aria-hidden="true" className="text-gold-ink" />
						<input
							value={query}
							onChange={(event) => {
								setQuery(event.target.value);
								setSelected(0);
							}}
							onKeyDown={(event) => {
								if (event.key === "ArrowDown" || event.key === "ArrowUp") {
									event.preventDefault();
									const step = event.key === "ArrowDown" ? 1 : -1;
									setSelected(
										(current + step + items.length) % (items.length || 1),
									);
								} else if (event.key === "Enter") {
									const item = items[current];
									if (!item) return;
									close();
									item.run();
								}
							}}
							aria-label="Search conversations and pages"
							placeholder="Jump to a person or page…"
							className="h-14 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-ink"
						/>
					</div>
					<div className="max-h-[50dvh] overflow-y-auto p-2">
						{items.map((item, index) => (
							<button
								key={item.key}
								type="button"
								onMouseMove={() => setSelected(index)}
								onClick={() => {
									close();
									item.run();
								}}
								className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors ${index === current ? "bg-raised" : ""}`}
							>
								{item.media}
								<span className="min-w-0 flex-1">
									<span className="block truncate font-medium text-sm">
										{item.label}
									</span>
									<span className="block text-muted-ink text-xs">
										{item.hint}
									</span>
								</span>
								{index === current && (
									<CornerDownLeft
										size={15}
										aria-hidden="true"
										className="text-muted-ink"
									/>
								)}
							</button>
						))}
						{!items.length && (
							<p className="px-4 py-10 text-center text-muted-ink text-sm">
								Nothing matches “{query}”.
							</p>
						)}
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
