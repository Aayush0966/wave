"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";
import { useTheme } from "@/components/theme-provider";

const Toaster = ({ ...props }: ToasterProps) => {
	const { theme = "system" } = useTheme();

	return (
		<Sonner
			theme={theme as ToasterProps["theme"]}
			className="toaster group"
			style={
				{
					"--normal-bg": "var(--hz-card)",
					"--normal-text": "var(--hz-text)",
					"--normal-border": "var(--hz-border)",
				} as React.CSSProperties
			}
			{...props}
		/>
	);
};

export { Toaster };
