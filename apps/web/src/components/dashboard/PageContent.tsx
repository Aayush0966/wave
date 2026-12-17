import type { ReactNode } from "react";

export default function PageContent({
	title,
	description,
	action,
	children,
}: {
	title: string;
	description: string;
	action?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="hz-paper min-h-0 min-w-0 flex-1 overflow-y-auto text-ink">
			<div className="hz-stagger mx-auto w-full max-w-3xl px-5 py-7 sm:px-10 sm:py-10">
				<header className="mb-8 flex items-start justify-between gap-4">
					<div>
						<h1 className="font-display text-5xl sm:text-6xl">{title}</h1>
						<p className="mt-2 text-muted-ink text-sm">{description}</p>
					</div>
					{action}
				</header>
				{children}
			</div>
		</div>
	);
}
