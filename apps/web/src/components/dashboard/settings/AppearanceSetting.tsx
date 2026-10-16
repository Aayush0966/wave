"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { switchTheme } from "@/components/ThemeToggle";
import { useTheme } from "@/components/theme-provider";

const choices = [
	{ value: "light", label: "Light", icon: Sun },
	{ value: "dark", label: "Dark", icon: Moon },
	{ value: "system", label: "System", icon: Monitor },
] as const;
export default function AppearanceSetting() {
	const { theme, setTheme } = useTheme();
	return (
		<fieldset aria-label="Appearance" className="mt-4 grid grid-cols-3 gap-2">
			{choices.map(({ value, label, icon: Icon }) => (
				<button
					key={value}
					type="button"
					aria-pressed={theme === value}
					onClick={(event) =>
						switchTheme(value, setTheme, { x: event.clientX, y: event.clientY })
					}
					className={`flex items-center justify-center gap-2 rounded-2xl border px-3 py-4 text-sm outline-none transition-all focus-visible:ring-2 focus-visible:ring-gold-bright active:scale-95 ${theme === value ? "hz-own border-transparent shadow-soft" : "border-line bg-card text-muted-ink hover:-translate-y-0.5 hover:text-ink"}`}
				>
					<Icon size={16} />
					{label}
				</button>
			))}
		</fieldset>
	);
}
