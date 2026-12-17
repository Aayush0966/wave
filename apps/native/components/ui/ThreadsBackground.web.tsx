import { type ThreadsLook, threadsHtml } from "@/lib/threads-html";

export function ThreadsBackground(look: ThreadsLook) {
	return (
		<iframe
			aria-hidden
			tabIndex={-1}
			title="Animated background"
			srcDoc={threadsHtml(look)}
			style={{
				position: "absolute",
				inset: 0,
				width: "100%",
				height: "100%",
				border: 0,
				pointerEvents: "none",
			}}
		/>
	);
}
