"use client";

import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useState,
} from "react";

type Theme = "light" | "dark" | "system";

type ThemeContextValue = {
	theme: Theme;
	setTheme: (theme: Theme) => void;
};

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function getSystemTheme(): "light" | "dark" {
	return window.matchMedia("(prefers-color-scheme: dark)").matches
		? "dark"
		: "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
	const [theme, setThemeState] = useState<Theme>("system");

	useEffect(() => {
		const storedTheme = localStorage.getItem("theme") as Theme | null;
		if (
			storedTheme === "light" ||
			storedTheme === "dark" ||
			storedTheme === "system"
		) {
			setThemeState(storedTheme);
		}
	}, []);

	useEffect(() => {
		const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
		const applyTheme = () => {
			const resolvedTheme = theme === "system" ? getSystemTheme() : theme;
			document.documentElement.classList.toggle(
				"dark",
				resolvedTheme === "dark",
			);
			document.documentElement.classList.toggle(
				"light",
				resolvedTheme === "light",
			);
		};

		applyTheme();
		mediaQuery.addEventListener("change", applyTheme);
		return () => mediaQuery.removeEventListener("change", applyTheme);
	}, [theme]);

	const setTheme = (nextTheme: Theme) => {
		localStorage.setItem("theme", nextTheme);
		setThemeState(nextTheme);
	};

	return (
		<ThemeContext.Provider value={{ theme, setTheme }}>
			{theme === "system" ? (
				<>
					<meta
						name="theme-color"
						media="(prefers-color-scheme: light)"
						content="#ffffff"
					/>
					<meta
						name="theme-color"
						media="(prefers-color-scheme: dark)"
						content="#202428"
					/>
				</>
			) : (
				<meta
					name="theme-color"
					content={theme === "dark" ? "#202428" : "#ffffff"}
				/>
			)}
			{children}
		</ThemeContext.Provider>
	);
}

export function useTheme() {
	const context = useContext(ThemeContext);
	if (!context) {
		throw new Error("useTheme must be used within ThemeProvider");
	}
	return context;
}
