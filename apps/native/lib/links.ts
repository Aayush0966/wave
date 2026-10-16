export type TextPart = { text: string; url?: string };

const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;

/** Splits message text into plain runs and web links, leaving trailing punctuation out of the link. */
export function splitLinks(content: string): TextPart[] {
	const parts: TextPart[] = [];
	let end = 0;
	for (const match of content.matchAll(LINK)) {
		let text = match[0].replace(/[.,!?;:]+$/, "");
		while (text.endsWith(")") && !text.includes("(")) text = text.slice(0, -1);
		const url = /^www\./i.test(text) ? `https://${text}` : text;
		try {
			if (!new URL(url).hostname.includes(".")) continue;
		} catch {
			continue;
		}
		if (match.index > end)
			parts.push({ text: content.slice(end, match.index) });
		parts.push({ text, url });
		end = match.index + text.length;
	}
	if (end < content.length) parts.push({ text: content.slice(end) });
	return parts;
}
