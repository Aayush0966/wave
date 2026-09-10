"use client";

import { toast } from "sonner";
import { trpc } from "@/lib/trpc-client";

export default function PresenceSetting() {
	const me = trpc.user.me.useQuery();
	const utils = trpc.useUtils();
	const visibility = trpc.presence.setVisibility.useMutation({
		onSuccess: ({ showLastSeen }) => {
			utils.user.me.setData(undefined, (profile) =>
				profile ? { ...profile, showLastSeen } : profile,
			);
			void utils.presence.get.invalidate();
		},
		onError: () => toast.error("Couldn’t update activity visibility."),
	});
	return (
		<label className="flex cursor-pointer items-center justify-between gap-4">
			<span>
				<span className="block font-medium text-sm">Last seen and online</span>
				<span className="mt-1 block text-gray-500 text-xs dark:text-text-secondary">
					Share your Wave activity with people you chat with. Visibility works
					both ways.
				</span>
			</span>
			<input
				type="checkbox"
				className="size-5 shrink-0 accent-emerald-600"
				checked={me.data?.showLastSeen ?? false}
				disabled={!me.data || visibility.isPending}
				onChange={(event) =>
					visibility.mutate({ showLastSeen: event.target.checked })
				}
			/>
		</label>
	);
}
