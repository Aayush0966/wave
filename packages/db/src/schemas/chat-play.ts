import { z } from "zod";

/** One minute of buzzing that starts as gentle pulses and builds to a constant rumble. */
function rumbleTimings() {
	const timings = [0];
	for (let elapsed = 0; elapsed < 60_000; ) {
		const intensity = Math.min(1, elapsed / 45_000);
		const on = Math.round(150 + 850 * intensity);
		const off = Math.round(500 - 470 * intensity);
		timings.push(on, off);
		elapsed += on + off;
	}
	return timings;
}

export const knockPatterns = {
	soft: { name: "Soft tap", timings: [0, 65] },
	double: { name: "Double tap", timings: [0, 170, 160, 170] },
	triple: { name: "Three quick taps", timings: [0, 110, 100, 110, 100, 110] },
	heartbeat: { name: "Heartbeat", timings: [0, 90, 80, 220, 420, 90, 80, 220] },
	rumble: { name: "Earthquake · 1 min", timings: rumbleTimings() },
};

export const knockPattern = z.enum([
	"soft",
	"double",
	"triple",
	"heartbeat",
	"rumble",
]);
export const knockDurationMs = (pattern: keyof typeof knockPatterns) =>
	knockPatterns[pattern].timings.reduce((total, step) => total + step, 0);
export const knockChannel = (pattern: keyof typeof knockPatterns) =>
	`wave-knock-${pattern}`;
export const knockCooldownMs = 5 * 60_000;

export const drawingInk = [
	"#231C30",
	"#A93665",
	"#3C58BB",
	"#198269",
	"#B66B16",
] as const;
export const drawingSize = 1000;
export const drawingStrokeLimit = 30;
export const drawingPointLimit = 128;
export const drawingGuessLimit = 6;

const drawingPoint = z.number().int().min(0).max(drawingSize);
const drawingStroke = z.object({
	color: z.enum(drawingInk),
	points: z
		.array(z.tuple([drawingPoint, drawingPoint]))
		.min(1)
		.max(drawingPointLimit),
});
export type DrawingStroke = z.infer<typeof drawingStroke>;

export const drawingStrokes = z
	.array(drawingStroke)
	.min(1)
	.max(drawingStrokeLimit);
