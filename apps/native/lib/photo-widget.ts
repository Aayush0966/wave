import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";
import { apiClient } from "./api-client";

type Widget = {
	selection(): { userId: string | null; chatId: string | null };
	select(userId: string | null, chatId: string | null): Promise<void>;
	display(userId: string, chatId: string, photo: string | null): Promise<void>;
	pin(): Promise<boolean>;
};
export const widget =
	Platform.OS === "android"
		? requireOptionalNativeModule<Widget>("WaveWidget")
		: null;

let revision = 0;
export async function refreshWidget(owner: string, sourceChat?: string) {
	if (!widget) return;
	const { userId, chatId } = widget.selection();
	if (!userId || !chatId) return;
	if (owner !== userId) {
		if (!sourceChat) await widget.select(null, null);
		return;
	}
	if (sourceChat && sourceChat !== chatId) return;
	const request = ++revision;
	try {
		const data = await apiClient.together.latest.query({ chatId });
		if (request !== revision) return;
		if (data?.userId === userId)
			await widget.display(userId, chatId, data.photo);
		else await widget.select(null, null);
	} catch (error) {
		const code = (error as { data?: { code?: string } }).data?.code;
		if (
			request === revision &&
			code &&
			["FORBIDDEN", "UNAUTHORIZED", "NOT_FOUND"].includes(code)
		)
			await widget.select(null, null);
	}
}
