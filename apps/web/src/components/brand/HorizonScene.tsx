import { useId } from "react";
import { cn } from "@/lib/utils";
import WaveMark from "./WaveMark";

function waveLine(width: number, period: number, amp: number) {
	let d = "M0 30";
	for (let x = 0; x < width; x += period) {
		d += ` C${x + period * 0.17} ${30 - amp} ${x + period * 0.33} ${30 - amp} ${x + period * 0.5} 30`;
		d += ` C${x + period * 0.67} ${30 + amp} ${x + period * 0.83} ${30 + amp} ${x + period} 30`;
	}
	return d;
}

const stars = [
	[60, 70, 1.6],
	[110, 130, 1.2],
	[300, 60, 1.8],
	[330, 170, 1.1],
	[48, 210, 1.3],
	[255, 115, 1.4],
	[190, 40, 1.2],
	[345, 250, 1.5],
	[92, 285, 1],
] as const;

/**
 * The WAVE horizon: a sun over gold water by day, a moon and stars in dark mode.
 * Pure SVG + CSS animation, so it costs nothing to ship and respects reduced motion.
 */
export default function HorizonScene({
	className,
	logo = true,
}: {
	className?: string;
	logo?: boolean;
}) {
	const id = useId().replace(/:/g, "");
	return (
		<div
			aria-hidden="true"
			className={cn(
				"relative isolate aspect-[37/62] overflow-hidden rounded-t-full rounded-b-[28px] bg-linear-to-b from-[#14503f] to-[#03140f] shadow-float dark:from-[#0b2b32] dark:to-[#020807]",
				className,
			)}
		>
			<svg
				aria-hidden="true"
				viewBox="0 0 370 620"
				preserveAspectRatio="xMidYMid slice"
				className="absolute inset-0 h-full w-full"
			>
				<defs>
					<linearGradient id={`${id}-sun`} x1="0" y1="0" x2="1" y2="1">
						<stop offset="0" stopColor="#f6dc9b" />
						<stop offset="1" stopColor="#a97827" />
					</linearGradient>
					<linearGradient id={`${id}-moon`} x1="0" y1="0" x2="1" y2="1">
						<stop offset="0" stopColor="#fdf7e8" />
						<stop offset="1" stopColor="#cbbd97" />
					</linearGradient>
					<radialGradient id={`${id}-halo`}>
						<stop offset="0" stopColor="#f0cf85" stopOpacity="0.55" />
						<stop offset="1" stopColor="#f0cf85" stopOpacity="0" />
					</radialGradient>
					<linearGradient id={`${id}-sea`} x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stopColor="#0a3328" />
						<stop offset="1" stopColor="#020d0a" />
					</linearGradient>
				</defs>
				<g className="hidden dark:block">
					{stars.map(([x, y, r], i) => (
						<circle
							key={`${x}-${y}`}
							cx={x}
							cy={y}
							r={r}
							fill="#fdf2de"
							className="animate-twinkle"
							style={{ animationDelay: `${i * 410}ms` }}
						/>
					))}
				</g>
				<g className="animate-sun">
					<circle cx="185" cy="330" r="210" fill={`url(#${id}-halo)`} />
					<circle
						cx="185"
						cy="330"
						r="108"
						fill={`url(#${id}-sun)`}
						className="dark:hidden"
					/>
					<g className="hidden dark:block">
						<circle cx="185" cy="310" r="86" fill={`url(#${id}-moon)`} />
						<circle cx="152" cy="284" r="14" fill="#cbbd97" opacity="0.45" />
						<circle cx="218" cy="336" r="21" fill="#cbbd97" opacity="0.35" />
						<circle cx="207" cy="270" r="9" fill="#cbbd97" opacity="0.4" />
					</g>
				</g>
				<g
					className="dark:hidden"
					fill="none"
					stroke="#f6dc9b"
					strokeOpacity="0.7"
					strokeWidth="1.6"
					strokeLinecap="round"
				>
					<g className="animate-float">
						<path d="M76 205q11-12 22 0q11-12 22 0" />
						<path d="M118 240q8-9 16 0q8-9 16 0" />
					</g>
				</g>
				<rect y="368" width="370" height="252" fill={`url(#${id}-sea)`} />
				<ellipse
					cx="185"
					cy="384"
					rx="150"
					ry="10"
					fill="#f0cf85"
					opacity="0.16"
				/>
				{[0, 1, 2, 3, 4, 5, 6].map((i) => (
					<g key={i} transform={`translate(0 ${364 + i * 36})`}>
						<path
							d={waveLine(740, 185, 7 + i * 2)}
							fill="none"
							stroke="#e8c988"
							strokeOpacity={0.78 - i * 0.09}
							strokeWidth="1.3"
							className={i % 2 ? "animate-drift-reverse" : "animate-drift"}
							style={{ animationDuration: `${14 + i * 3}s` }}
						/>
					</g>
				))}
			</svg>
			{logo && (
				<WaveMark className="absolute top-[16%] left-1/2 w-[34%] -translate-x-1/2 text-[#fdf2de]" />
			)}
		</div>
	);
}
