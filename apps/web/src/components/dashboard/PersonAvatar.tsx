import { cn } from "@/lib/utils";

export default function PersonAvatar({
	name,
	image,
	className,
}: {
	name: string;
	image?: string | null;
	className?: string;
}) {
	const initials =
		name
			.trim()
			.split(/\s+/)
			.slice(0, 2)
			.map((part) => part[0] ?? "")
			.join("")
			.toUpperCase() || "?";
	return image ? (
		<img
			src={image}
			alt=""
			className={cn("size-10 shrink-0 rounded-full object-cover", className)}
		/>
	) : (
		<span
			aria-hidden="true"
			className={cn(
				"hz-own flex size-10 shrink-0 items-center justify-center rounded-full font-medium text-sm",
				className,
			)}
		>
			{initials}
		</span>
	);
}
