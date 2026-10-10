"use client";
import { useSyncExternalStore } from "react";
import Threads from "@/components/reactbits/Threads";

const subscribe = (notify: () => void) => {
	const observer = new MutationObserver(notify);
	observer.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ["class"],
	});
	return () => observer.disconnect();
};
const isDark = () => document.documentElement.classList.contains("dark");

export default function LandingWaves({
	className = "",
}: {
	className?: string;
}) {
	const dark = useSyncExternalStore(subscribe, isDark, () => false);
	return (
		<div aria-hidden="true" className={`pointer-events-none ${className}`}>
			<Threads
				color={dark ? "#e8c988" : "#0e4234"}
				accentColor={dark ? "#3f9a7d" : "#c2913f"}
				amplitude={1.6}
				distance={0.35}
				angle={-8}
				lineCount={70}
				fade={0.22}
				opacity={dark ? 0.75 : 0.55}
				enableMouseInteraction
				parting={0.35}
			/>
		</div>
	);
}
