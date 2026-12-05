import { memoryDayKey, memoryRanges } from "@wave/state";
import { useMemo } from "react";
import { trpc } from "@/lib/trpc-client";
import { useNow } from "./useNow";

/** Today's "on this day" memories; the ranges move at local midnight. */
export function useMemories(enabled = true) {
	const now = useNow(5 * 60_000);
	const day = memoryDayKey(new Date(now));
	// biome-ignore lint/correctness/useExhaustiveDependencies: Ranges only change when the day does.
	const ranges = useMemo(() => memoryRanges(), [day]);
	return trpc.memory.list.useQuery(
		{ ranges },
		{ enabled: enabled && ranges.length > 0, staleTime: 30 * 60_000 },
	);
}
