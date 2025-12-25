"use client";

import { gifOriginUrl } from "@wave/db/schemas/catalog-gif";
import {
	type PickerEntry,
	pickerGroups,
	searchPicker,
} from "@wave/state/emoji/picker";
import { useGifSearch } from "@wave/state/emoji/useGifSearch";
import { useMemo, useRef, useState } from "react";

export default function ExpressionPicker({
	onEmoji,
	onGif,
	onLibrary,
}: {
	onEmoji: (emoji: string) => void;
	onGif?: (entry: PickerEntry) => void;
	onLibrary: () => void;
}) {
	const [gifs, setGifs] = useState(false);
	const [query, setQuery] = useState("");
	const [group, setGroup] = useState("");
	const [limit, setLimit] = useState(64);
	const scroll = useRef<HTMLDivElement>(null);
	const reset = () => {
		setLimit(64);
		if (scroll.current) scroll.current.scrollTop = 0;
	};
	const showGifs = gifs && !!onGif;
	const activeGroup = !showGifs && group === "GIPHY" ? "" : group;
	const local = useMemo(
		() => searchPicker(query, activeGroup, showGifs),
		[query, activeGroup, showGifs],
	);
	const library = showGifs && activeGroup === "GIPHY";
	const online = useGifSearch("", query, library);
	const results = library ? online.items : local;
	const groups = showGifs
		? ["GIPHY", "", ...pickerGroups]
		: ["", ...pickerGroups];
	return (
		<section
			aria-label="Emoji and GIF picker"
			className="mb-2 w-full max-w-md rounded-2xl border border-gray-200 bg-white p-3 shadow-md dark:border-gray-700 dark:bg-gray-900"
		>
			<div className="mb-2 flex items-center gap-2">
				{(onGif ? ["Emoji", "GIFs"] : ["Emoji"]).map((label, i) => (
					<button
						type="button"
						key={label}
						aria-pressed={showGifs === !!i}
						onClick={() => {
							setGifs(!!i);
							setGroup(i ? "GIPHY" : "");
							reset();
						}}
						className="rounded-full px-3 py-1.5 font-medium text-sm aria-pressed:bg-gray-100 dark:aria-pressed:bg-gray-800"
					>
						{label}
					</button>
				))}
				{showGifs && (
					<button
						type="button"
						onClick={onLibrary}
						className="ml-auto text-sm underline"
					>
						From device
					</button>
				)}
			</div>
			<div className="flex gap-2">
				<input
					aria-label={showGifs ? "Search GIFs" : "Search emoji"}
					placeholder={showGifs ? "Search GIFs" : "Search emoji"}
					value={query}
					onChange={(e) => {
						setQuery(e.target.value);
						reset();
					}}
					className="min-w-0 flex-1 rounded-lg bg-gray-100 px-3 py-2 text-sm dark:bg-gray-800"
				/>
				<select
					aria-label="Category"
					value={activeGroup}
					onChange={(e) => {
						setGroup(e.target.value);
						reset();
					}}
					className="max-w-36 rounded-lg bg-gray-100 px-2 text-sm dark:bg-gray-800"
				>
					{groups.map((g) => (
						<option key={g} value={g}>
							{g || (showGifs ? "Animated emoji" : "All categories")}
						</option>
					))}
				</select>
			</div>
			<div
				ref={scroll}
				className="mt-2 h-44 overflow-y-auto overscroll-contain"
			>
				<div className={showGifs ? "grid grid-cols-4" : "grid grid-cols-8"}>
					{results.slice(0, limit).map((item) => (
						<button
							type="button"
							key={item.symbol}
							aria-label={`Insert ${item.name}${showGifs ? " GIF" : ""}`}
							title={item.name}
							className="flex min-h-10 items-center justify-center rounded-lg text-2xl hover:bg-gray-100 dark:hover:bg-gray-800"
							onClick={() => (showGifs ? onGif?.(item) : onEmoji(item.symbol))}
						>
							{showGifs && item.gifId ? (
								<img
									src={item.preview ?? gifOriginUrl(item.gifId, true)}
									loading="lazy"
									width={58}
									height={58}
									alt=""
								/>
							) : (
								item.symbol
							)}
						</button>
					))}
				</div>
				{results.length === 0 && (
					<p className="p-3 text-gray-500 text-sm">
						{library && online.loading
							? "Loading GIFs…"
							: library && online.error
								? online.errorMessage || "Could not load GIFs"
								: "No matches"}
					</p>
				)}
				{library && (online.next !== null || online.error) && (
					<button
						type="button"
						disabled={online.loading}
						className="w-full py-2 text-sm underline disabled:opacity-50"
						onClick={
							online.error
								? online.retry
								: () => {
										online.more();
										setLimit((n) => n + 64);
									}
						}
					>
						{online.loading
							? "Loading GIFs…"
							: online.error
								? "Retry GIF search"
								: "More GIFs"}
					</button>
				)}
				{!library && limit < results.length && (
					<button
						type="button"
						className="w-full py-2 text-sm underline"
						onClick={() => setLimit((n) => n + 64)}
					>
						Show more
					</button>
				)}
			</div>
			{showGifs && library && (
				<p className="mt-1 text-right text-gray-500 text-xs">
					<a href="https://giphy.com/" target="_blank" rel="noreferrer">
						Powered by GIPHY
					</a>
				</p>
			)}
			{showGifs && !library && (
				<p className="mt-1 text-right text-gray-500 text-xs">
					<a
						href="https://googlefonts.github.io/noto-emoji-animation/"
						target="_blank"
						rel="noreferrer"
					>
						Google Noto Emoji
					</a>{" "}
					·{" "}
					<a
						href="https://creativecommons.org/licenses/by/4.0/"
						target="_blank"
						rel="noreferrer"
					>
						CC BY 4.0
					</a>
				</p>
			)}
		</section>
	);
}
