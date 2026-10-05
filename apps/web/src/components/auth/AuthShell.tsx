import Link from "next/link";
import HorizonScene from "@/components/brand/HorizonScene";
import WaveMark from "@/components/brand/WaveMark";
import ThemeToggle from "@/components/ThemeToggle";

export default function AuthShell({
	line,
	accent,
	children,
}: {
	line: string;
	accent: string;
	children: React.ReactNode;
}) {
	return (
		<div className="grid min-h-dvh bg-bg p-3 text-ink lg:grid-cols-2 lg:gap-3">
			<div className="hz-paper relative hidden flex-col items-center justify-center gap-10 overflow-hidden rounded-[32px] border border-line bg-surface p-10 lg:flex">
				<HorizonScene className="w-full max-w-[min(17rem,30vh)]" />
				<p className="max-w-md animate-rise text-center font-display text-5xl leading-tight">
					{line}
					<span className="block text-gold-ink italic">{accent}</span>
				</p>
			</div>
			<div className="relative flex flex-col rounded-[32px] border border-line bg-surface">
				<div className="flex items-center justify-between p-5">
					<Link href="/" aria-label="WAVE home">
						<WaveMark className="w-12" />
					</Link>
					<ThemeToggle />
				</div>
				<div className="flex flex-1 items-center justify-center px-6 pb-16">
					<div className="w-full max-w-md animate-rise">{children}</div>
				</div>
			</div>
		</div>
	);
}
