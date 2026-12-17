import { View } from "react-native";
import Svg, {
	Circle,
	Defs,
	LinearGradient,
	Path,
	Rect,
	Stop,
} from "react-native-svg";
import { useTheme } from "@/lib/theme";

/** Backdrop for page headers: a warm sky with a low sun and contour lines, in the current theme's colors. */
export function HeaderArt() {
	const { colors, dark } = useTheme();
	const line = colors.accent;
	return (
		<View
			pointerEvents="none"
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			style={{ position: "absolute", inset: 0 }}
		>
			<Svg width="100%" height="100%">
				<Defs>
					<LinearGradient id="header-sky" x1="0" y1="0" x2="0" y2="1">
						<Stop
							offset="0"
							stopColor={colors.accentSoft}
							stopOpacity={dark ? 0.9 : 0.95}
						/>
						<Stop offset="1" stopColor={colors.background} stopOpacity={1} />
					</LinearGradient>
				</Defs>
				<Rect width="100%" height="100%" fill="url(#header-sky)" />
			</Svg>
			<Svg
				style={{ position: "absolute", right: 0, top: 0 }}
				width={240}
				height={190}
				viewBox="0 0 240 190"
			>
				<Circle cx={190} cy={58} r={120} fill={line} opacity={0.035} />
				<Circle cx={190} cy={58} r={84} fill={line} opacity={0.045} />
				<Circle cx={190} cy={58} r={52} fill={line} opacity={0.06} />
				{[112, 130, 148].map((y, index) => (
					<Path
						key={y}
						d={`M10 ${y} q 30 -16 60 0 t 60 0 t 60 0 t 60 0`}
						stroke={line}
						strokeWidth={1.2}
						fill="none"
						opacity={0.16 - index * 0.04}
					/>
				))}
			</Svg>
		</View>
	);
}
