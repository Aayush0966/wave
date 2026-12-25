import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { refreshWidget, widget } from "./photo-widget";

const task = "wave-photo-widget";
if (widget) {
	TaskManager.defineTask<Notifications.NotificationTaskPayload>(
		task,
		async ({ data, error }) => {
			if (error || !data || !("data" in data) || !data.data?.dataString) return;
			try {
				const payload = JSON.parse(data.data.dataString);
				if (
					payload.type === "widget" &&
					typeof payload.userId === "string" &&
					typeof payload.chatId === "string"
				)
					await refreshWidget(payload.userId, payload.chatId);
			} catch {
				// The next foreground refresh also covers missed or malformed pushes.
			}
		},
	);
	void TaskManager.isTaskRegisteredAsync(task)
		.then((registered) =>
			registered ? null : Notifications.registerTaskAsync(task),
		)
		.catch(() => {});
}
