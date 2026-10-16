import { threadsCss, threadsScript } from "./threads-bundle";

export type ThreadsLook = {
	color: string;
	accent: string;
	from: string;
	to: string;
	opacity: number;
	angle: number;
};

export function threadsHtml(look: ThreadsLook) {
	const config = JSON.stringify(look).replaceAll("<", "\\u003c");
	return `<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>${threadsCss}body{background:linear-gradient(${look.from},${look.to})}</style>
<div id="root"></div>
<script>window.__WAVE_BG=${config}</script>
<script>${threadsScript}</script>`;
}
