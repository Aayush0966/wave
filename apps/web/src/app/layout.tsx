import "@fontsource-variable/instrument-sans";
import Script from "next/script";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import type { Metadata } from "next";
import "../index.css";
import Providers from "@/components/providers";

export const metadata: Metadata = {
	title: "WAVE — conversations that feel like home",
	description:
		"Messages, voice notes, photos and calls with the people you care about.",
};

// Applies the saved theme before first paint, so dark mode never flashes light.
const themeScript = `try{var t=localStorage.getItem("theme");var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.add(d?"dark":"light")}catch(e){}`;

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<script dangerouslySetInnerHTML={{ __html: themeScript }} />
			</head>
			<body className="font-sans antialiased">
				<Providers>{children}</Providers>
				<Script src="https://apogee.lowkeybuilds.dev/tracker.js" data-site="d1767f7a6d0d7c5fc5180a31d" strategy="afterInteractive" />
			</body>
		</html>
	);
}
