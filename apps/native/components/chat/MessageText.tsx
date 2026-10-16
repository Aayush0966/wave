import { memo, useMemo } from "react";
import { Linking, type StyleProp, type TextStyle } from "react-native";
import { Text } from "@/components/ui/Text";
import { splitLinks } from "@/lib/links";
import { toast } from "@/lib/toast";

async function open(url: string) {
	try {
		const { openBrowserAsync } = await import("expo-web-browser");
		await openBrowserAsync(url);
	} catch {
		await Linking.openURL(url).catch(() =>
			toast.error("Couldn’t open that link."),
		);
	}
}

/** Message body with web links that open in an in-app browser. */
function MessageText({
	content,
	style,
}: {
	content: string;
	style?: StyleProp<TextStyle>;
}) {
	const parts = useMemo(() => splitLinks(content), [content]);
	return (
		<Text variant="body" style={style}>
			{parts.map(({ text, url }, index) =>
				url ? (
					<Text
						key={index}
						accessibilityRole="link"
						className=""
						style={[style, { textDecorationLine: "underline" }]}
						onPress={() => void open(url)}
					>
						{text}
					</Text>
				) : (
					text
				),
			)}
		</Text>
	);
}

export default memo(MessageText);
