import { cn } from "@/lib/utils";

const water = (
	<g
		fill="none"
		stroke="var(--hz-gold-bright)"
		strokeWidth="1.6"
		strokeLinecap="round"
	>
		<path d="M22 118c16-10 32-10 48 0s32 10 48 0 32-10 48 0 32 10 32 0" />
		<path d="M44 136c14-8 28-8 42 0s28 8 42 0 28-8 42 0" opacity="0.6" />
		<path d="M70 153c12-7 24-7 36 0s24 7 36 0" opacity="0.35" />
	</g>
);

type Props = { className?: string };

function Frame({ className, children }: Props & { children: React.ReactNode }) {
	return (
		<svg
			viewBox="0 0 220 170"
			aria-hidden="true"
			className={cn("mx-auto w-44", className)}
		>
			<circle cx="110" cy="84" r="78" fill="var(--hz-glow)" />
			{children}
		</svg>
	);
}

/** A paper boat on gold water: nothing here yet. */
export function BoatArt(props: Props) {
	return (
		<Frame {...props}>
			<circle
				cx="158"
				cy="46"
				r="17"
				fill="var(--hz-gold-bright)"
				className="animate-float"
			/>
			<g className="animate-bob" style={{ transformOrigin: "110px 110px" }}>
				<path d="M58 88h104l-24 30H82Z" fill="var(--hz-brand)" />
				<path d="M110 26v58H66Z" fill="var(--hz-brand)" opacity="0.82" />
				<path d="M116 42v42h36Z" fill="var(--hz-brand)" opacity="0.6" />
			</g>
			{water}
		</Frame>
	);
}

/** A message in a bottle: an empty conversation. */
export function BottleArt(props: Props) {
	return (
		<Frame {...props}>
			<g className="animate-bob" style={{ transformOrigin: "110px 100px" }}>
				<g transform="rotate(-18 110 90)">
					<rect
						x="46"
						y="64"
						width="108"
						height="52"
						rx="26"
						fill="var(--hz-brand)"
						opacity="0.14"
						stroke="var(--hz-brand)"
						strokeWidth="2.5"
					/>
					<path
						d="M154 78h22v24h-22"
						fill="none"
						stroke="var(--hz-brand)"
						strokeWidth="2.5"
					/>
					<rect
						x="176"
						y="76"
						width="14"
						height="28"
						rx="5"
						fill="var(--hz-terra)"
					/>
					<rect
						x="72"
						y="76"
						width="66"
						height="28"
						rx="8"
						fill="var(--hz-gold-bright)"
					/>
					<path
						d="M84 86h42M84 95h28"
						stroke="var(--hz-on-brand)"
						strokeWidth="3"
						strokeLinecap="round"
					/>
				</g>
			</g>
			{water}
		</Frame>
	);
}

/** A lighthouse sweeping the dark: searching, or lost. */
export function LighthouseArt(props: Props) {
	return (
		<Frame {...props}>
			<g className="animate-beam" style={{ transformOrigin: "110px 46px" }}>
				<path
					d="M110 46 8 10v72Z"
					fill="var(--hz-gold-bright)"
					opacity="0.25"
				/>
				<path
					d="M110 46 212 10v72Z"
					fill="var(--hz-gold-bright)"
					opacity="0.25"
				/>
			</g>
			<path d="M96 58h28l12 58H84Z" fill="var(--hz-brand)" />
			<path d="M92 76h36l3 15H89Z" fill="var(--hz-terra)" opacity="0.9" />
			<rect
				x="94"
				y="32"
				width="32"
				height="28"
				rx="6"
				fill="var(--hz-brand)"
			/>
			<circle cx="110" cy="46" r="10" fill="var(--hz-gold-bright)" />
			<path d="M88 34 110 14l22 20Z" fill="var(--hz-brand)" />
			{water}
		</Frame>
	);
}
