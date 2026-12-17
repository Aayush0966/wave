import Link from "next/link";
import { LighthouseArt } from "@/components/brand/Illustrations";

export default function NotFound() {
	return (
		<div className="hz-paper flex min-h-dvh w-full flex-col items-center justify-center bg-surface p-8 text-center text-ink">
			<LighthouseArt className="w-64" />
			<p className="mt-6 font-display text-8xl text-gold-ink">404</p>
			<h1 className="mt-2 font-display text-4xl">This page drifted away</h1>
			<p className="mt-2 max-w-sm text-muted-ink text-sm">
				The link might be old, or the conversation is no longer here.
			</p>
			<Link
				href="/dashboard"
				className="hz-button mt-8 rounded-full px-7 py-3 font-medium text-sm"
			>
				Back to shore
			</Link>
		</div>
	);
}
