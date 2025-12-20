import { Tabs } from "expo-router";
import { TabBar } from "@/components/ui/TabBar";

export default function TabLayout() {
	return (
		<Tabs
			tabBar={(props) => <TabBar {...props} />}
			screenOptions={{ headerShown: false, animation: "shift" }}
		>
			<Tabs.Screen name="index" />
			<Tabs.Screen name="people" />
			<Tabs.Screen name="activity" />
			<Tabs.Screen name="profile" />
			<Tabs.Screen name="settings" />
		</Tabs>
	);
}
