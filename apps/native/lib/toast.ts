import { create } from "@wave/state";

export type Toast = {
	id: number;
	tone: "neutral" | "error" | "success";
	title: string;
	description?: string;
	action?: { label: string; onPress: () => void };
};

type ToastStore = {
	toasts: Toast[];
	show: (toast: Omit<Toast, "id">) => void;
	dismiss: (id: number) => void;
};

let nextId = 1;
export const useToastStore = create<ToastStore>()((set) => ({
	toasts: [],
	show: (toast) =>
		// Keep the newest three; older banners would only stack up behind them.
		set((state) => ({
			toasts: [...state.toasts, { ...toast, id: nextId++ }].slice(-3),
		})),
	dismiss: (id) =>
		set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) })),
}));

const show = (toast: Omit<Toast, "id">) => useToastStore.getState().show(toast);

/** Sonner-style API so screens read like the web app's toast calls. */
export const toast = Object.assign(
	(title: string, options?: Pick<Toast, "description" | "action">) =>
		show({ tone: "neutral", title, ...options }),
	{
		error: (title: string, options?: Pick<Toast, "description" | "action">) =>
			show({ tone: "error", title, ...options }),
		success: (title: string, options?: Pick<Toast, "description" | "action">) =>
			show({ tone: "success", title, ...options }),
	},
);
