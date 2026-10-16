import { Text as NativeText, type TextProps } from "react-native";

const variants = {
	display: "font-display-bold text-[42px] leading-[46px]",
	title: "font-display text-[26px] leading-[31px]",
	heading: "font-semibold text-base leading-6",
	body: "font-sans text-base leading-6",
	label: "font-medium text-sm leading-5",
	caption: "font-sans text-[13px] leading-[18px]",
	meta: "font-medium text-[11px] leading-4",
} as const;

const tones = {
	default: "text-foreground",
	muted: "text-muted",
	subtle: "text-subtle",
	accent: "text-accent-ink",
	danger: "text-danger",
	onAccent: "text-bubble-own-foreground",
	inverse: "text-background",
} as const;

export type TextVariant = keyof typeof variants;

/** Every string goes through here so type scale and font families stay consistent across screens. */
export function Text({
	variant = "body",
	tone = "default",
	className = "",
	...props
}: TextProps & {
	variant?: TextVariant;
	tone?: keyof typeof tones;
	className?: string;
}) {
	return (
		<NativeText
			className={`${variants[variant]} ${tones[tone]} ${className}`}
			maxFontSizeMultiplier={1.6}
			{...props}
		/>
	);
}
