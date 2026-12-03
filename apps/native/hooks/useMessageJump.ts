import type { MessageFull } from "@wave/db";
import { useChatStore } from "@wave/state";
import { useFocusEffect } from "expo-router";
import {
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import type { FlatList, FlatListProps } from "react-native";
import { toast } from "@/lib/toast";

type FocusRequest = ReturnType<typeof useChatStore.getState>["messageFocus"];
type ScrollFailure = NonNullable<
	FlatListProps<MessageFull>["onScrollToIndexFailed"]
>;
type ViewabilityChange = NonNullable<
	FlatListProps<MessageFull>["onViewableItemsChanged"]
>;

export function useMessageJump({
	chatId,
	messages,
	list,
	offset,
	loadUntilMessage,
}: {
	chatId: string;
	messages: MessageFull[];
	list: RefObject<FlatList<MessageFull> | null>;
	offset: RefObject<number>;
	loadUntilMessage: (
		messageId: string,
		signal: AbortSignal,
	) => Promise<boolean>;
}) {
	const [highlightedId, setHighlightedId] = useState<string | null>(null);
	const [jumping, setJumping] = useState(false);
	const [finding, setFinding] = useState(false);
	const rendered = useRef(messages);
	rendered.current = messages;
	const visible = useRef(new Map<string, number>());
	const failed = useRef<ScrollFailure | null>(null);
	const onScrollToIndexFailed = useCallback<ScrollFailure>(
		(info) => failed.current?.(info),
		[],
	);
	const onViewableItemsChanged = useCallback<ViewabilityChange>(
		({ viewableItems }) => {
			visible.current.clear();
			for (const { item, index } of viewableItems) {
				if (typeof index === "number") visible.current.set(item.id, index);
			}
		},
		[],
	);

	useFocusEffect(
		useCallback(() => {
			let cancel: (() => void) | undefined;
			const jump = (request: FocusRequest) => {
				if (request?.chatId !== chatId) return;
				cancel?.();
				// Transfer the request to this focused screen so reopening chat can't replay it.
				useChatStore.setState({ messageFocus: null });
				const { messageId } = request;
				const controller = new AbortController();
				let frame: number | undefined;
				let retry: ReturnType<typeof setTimeout> | undefined;
				let attempts = 0;
				const stop = () => {
					controller.abort();
					if (frame !== undefined) cancelAnimationFrame(frame);
					clearTimeout(retry);
					failed.current = null;
				};
				cancel = stop;
				const finish = (error?: string) => {
					if (controller.signal.aborted) return;
					stop();
					setJumping(false);
					setFinding(false);
					if (error) toast.error(error);
					else setHighlightedId(messageId);
				};
				const scroll = () => {
					if (controller.signal.aborted) return;
					const index = rendered.current.findIndex(
						(message) => message.id === messageId,
					);
					const view = list.current;
					if (view && index >= 0) {
						failed.current = ({ averageItemLength }) => {
							const anchor = visible.current.values().next().value;
							const approximate =
								anchor === undefined
									? index * averageItemLength
									: offset.current + (index - anchor) * averageItemLength;
							view.scrollToOffset({
								offset: Math.max(0, approximate),
								animated: false,
							});
						};
						view.scrollToIndex({ index, animated: false, viewPosition: 0.5 });
						failed.current = null;
					}
					retry = setTimeout(() => {
						if (visible.current.has(messageId)) finish();
						else if (++attempts < 12) scroll();
						else
							finish("Couldn’t jump to this message. Try selecting it again.");
					}, 120);
				};
				setHighlightedId(null);
				setJumping(true);
				setFinding(
					!useChatStore.getState().chatMessages[chatId]?.includes(messageId),
				);
				void loadUntilMessage(messageId, controller.signal).then((found) => {
					if (controller.signal.aborted) return;
					if (found) frame = requestAnimationFrame(scroll);
					else finish("Couldn’t load this message. Try searching again.");
				});
			};
			const unsubscribe = useChatStore.subscribe((state, previous) => {
				if (state.messageFocus !== previous.messageFocus)
					jump(state.messageFocus);
			});
			jump(useChatStore.getState().messageFocus);
			return () => {
				unsubscribe();
				cancel?.();
				setJumping(false);
				setFinding(false);
			};
		}, [chatId, list, loadUntilMessage, offset]),
	);

	useEffect(() => {
		if (!highlightedId) return;
		const timer = setTimeout(() => setHighlightedId(null), 2600);
		return () => clearTimeout(timer);
	}, [highlightedId]);

	return {
		finding,
		jumping,
		highlightedId,
		onScrollToIndexFailed,
		onViewableItemsChanged,
	};
}
