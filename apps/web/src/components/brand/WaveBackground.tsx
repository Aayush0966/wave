"use client";
import { useEffect, useRef } from "react";
import { createNoise2D } from "simplex-noise";

type Layer = {
	/** Resting height as a fraction of the canvas. */
	base: number;
	amplitude: number;
	speed: number;
	color: "brand" | "gold";
	fill: number;
	line: number;
};

const layers: Layer[] = [
	{
		base: 0.6,
		amplitude: 70,
		speed: 0.05,
		color: "gold",
		fill: 0.07,
		line: 0.45,
	},
	{
		base: 0.67,
		amplitude: 82,
		speed: 0.07,
		color: "brand",
		fill: 0.05,
		line: 0.22,
	},
	{
		base: 0.74,
		amplitude: 66,
		speed: 0.09,
		color: "gold",
		fill: 0.08,
		line: 0.38,
	},
	{
		base: 0.81,
		amplitude: 54,
		speed: 0.115,
		color: "brand",
		fill: 0.07,
		line: 0.25,
	},
	{
		base: 0.88,
		amplitude: 42,
		speed: 0.14,
		color: "gold",
		fill: 0.09,
		line: 0.32,
	},
];

/** Live layered waves drawn on a canvas. Follows the theme and leans toward the pointer. */
export default function WaveBackground({
	className = "",
}: {
	className?: string;
}) {
	const ref = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const canvas = ref.current;
		const ctx = canvas?.getContext("2d");
		if (!canvas || !ctx) return;

		const noise = createNoise2D();
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
		const colors = { brand: "", gold: "" };
		const readColors = () => {
			const style = getComputedStyle(document.documentElement);
			colors.brand = style.getPropertyValue("--hz-brand").trim();
			colors.gold = style.getPropertyValue("--hz-gold-bright").trim();
		};

		let width = 0;
		let height = 0;
		let frame = 0;
		let visible = true;
		let time = 0;
		let last = 0;
		const pointer = { x: 0, target: 0, strength: 0, inside: false };

		const draw = () => {
			ctx.clearRect(0, 0, width, height);
			const scale = Math.min(1, Math.max(0.55, width / 1100));
			layers.forEach((layer, index) => {
				ctx.beginPath();
				for (let x = 0; x <= width + 8; x += 8) {
					const swell = noise(x / 520 + index * 7, time * layer.speed);
					const ripple = noise(x / 190 - time * layer.speed, index * 3);
					const near = Math.exp(-(((x - pointer.x) / 170) ** 2));
					const y =
						height * layer.base +
						(swell + ripple * 0.3) * layer.amplitude * scale -
						near * pointer.strength * (26 + index * 7);
					if (x === 0) ctx.moveTo(x, y);
					else ctx.lineTo(x, y);
				}
				ctx.strokeStyle = colors[layer.color];
				ctx.globalAlpha = layer.line;
				ctx.lineWidth = 1.25;
				ctx.stroke();
				ctx.lineTo(width + 8, height);
				ctx.lineTo(0, height);
				ctx.closePath();
				ctx.fillStyle = colors[layer.color];
				ctx.globalAlpha = layer.fill;
				ctx.fill();
			});
			ctx.globalAlpha = 1;
		};

		const tick = (now: number) => {
			const delta = Math.min(0.05, (now - last) / 1000);
			last = now;
			time += delta;
			const ease = 1 - Math.exp(-delta * 5);
			pointer.x += (pointer.target - pointer.x) * ease;
			pointer.strength += ((pointer.inside ? 1 : 0) - pointer.strength) * ease;
			draw();
			frame = requestAnimationFrame(tick);
		};
		const sync = () => {
			cancelAnimationFrame(frame);
			frame = 0;
			if (reduced.matches) draw();
			else if (visible) {
				last = performance.now();
				frame = requestAnimationFrame(tick);
			}
		};

		const resize = () => {
			const ratio = Math.min(2, window.devicePixelRatio || 1);
			width = canvas.clientWidth;
			height = canvas.clientHeight;
			canvas.width = Math.round(width * ratio);
			canvas.height = Math.round(height * ratio);
			ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
			draw();
		};
		const onPointerMove = (event: PointerEvent) => {
			if (event.pointerType !== "mouse") return;
			const box = canvas.getBoundingClientRect();
			pointer.target = event.clientX - box.left;
			if (!pointer.inside) pointer.x = pointer.target;
			pointer.inside = event.clientY >= box.top && event.clientY <= box.bottom;
		};
		const onPointerLeave = () => {
			pointer.inside = false;
		};

		readColors();
		resize();
		sync();

		const sizes = new ResizeObserver(resize);
		sizes.observe(canvas);
		const view = new IntersectionObserver(([entry]) => {
			visible = entry?.isIntersecting ?? true;
			sync();
		});
		view.observe(canvas);
		const theme = new MutationObserver(() => {
			readColors();
			draw();
		});
		theme.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["class"],
		});
		reduced.addEventListener("change", sync);
		window.addEventListener("pointermove", onPointerMove, { passive: true });
		document.documentElement.addEventListener("pointerleave", onPointerLeave);
		return () => {
			cancelAnimationFrame(frame);
			sizes.disconnect();
			view.disconnect();
			theme.disconnect();
			reduced.removeEventListener("change", sync);
			window.removeEventListener("pointermove", onPointerMove);
			document.documentElement.removeEventListener(
				"pointerleave",
				onPointerLeave,
			);
		};
	}, []);

	return (
		// biome-ignore lint/a11y/noAriaHiddenOnFocusable: decorative canvas with no tabindex.
		<canvas
			ref={ref}
			aria-hidden="true"
			className={`pointer-events-none [mask-image:linear-gradient(to_bottom,transparent,black_30%,black_78%,transparent)] ${className}`}
		/>
	);
}
