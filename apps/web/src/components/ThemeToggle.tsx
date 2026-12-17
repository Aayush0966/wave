"use client";
import { Moon, Sun } from "lucide-react";
import { flushSync } from "react-dom";
import { cn } from "@/lib/utils";
import { useTheme } from "./theme-provider";

type Theme = "light" | "dark" | "system";

/** Switches theme with a circular reveal from the pointer, where supported. */
export function switchTheme(
	next: Theme,
	apply: (theme: Theme) => void,
	origin?: { x: number; y: number },
) {
	const dark =
		next === "dark" ||
		(next === "system" &&
			window.matchMedia("(prefers-color-scheme: dark)").matches);
	const commit = () => {
		flushSync(() => apply(next));
		const root = document.documentElement.classList;
		root.toggle("dark", dark);
		root.toggle("light", !dark);
	};
	if (
		!("startViewTransition" in document) ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	) {
		commit();
		return;
	}
	const x = origin?.x ?? window.innerWidth / 2;
	const y = origin?.y ?? window.innerHeight / 2;
	const radius = Math.hypot(
		Math.max(x, window.innerWidth - x),
		Math.max(y, window.innerHeight - y),
	);
	const transition = document.startViewTransition(commit);
	void transition.ready
		.then(() => {
			document.documentElement.animate(
				{
					clipPath: [
						`circle(0px at ${x}px ${y}px)`,
						`circle(${radius}px at ${x}px ${y}px)`,
					],
				},
				{
					duration: 650,
					easing: "cubic-bezier(0.65, 0, 0.35, 1)",
					pseudoElement: "::view-transition-new(root)",
				},
			);
		})
		.catch(() => {});
}

export default function ThemeToggle({ className }: { className?: string }) {
	const { setTheme } = useTheme();
	return (
		<button
			type="button"
			aria-label="Switch between light and dark mode"
			title="Light / dark"
			onClick={(event) =>
				switchTheme(
					document.documentElement.classList.contains("dark")
						? "light"
						: "dark",
					setTheme,
					event.clientX ? { x: event.clientX, y: event.clientY } : undefined,
				)
			}
			className={cn(
				"flex size-11 items-center justify-center rounded-2xl text-muted-ink outline-none transition-colors hover:bg-raised hover:text-ink focus-visible:ring-2 focus-visible:ring-gold-bright",
				className,
			)}
		>
			<Moon size={20} className="dark:hidden" aria-hidden="true" />
			<Sun size={20} className="hidden dark:block" aria-hidden="true" />
		</button>
	);
}
