import AsyncStorage from "@react-native-async-storage/async-storage";

/** Device-local storage that never throws; callers fall back to defaults when it is unavailable. */
export const storage = {
	async get(key: string) {
		try {
			return await AsyncStorage.getItem(key);
		} catch {
			return null;
		}
	},
	async set(key: string, value: string) {
		try {
			await AsyncStorage.setItem(key, value);
			return true;
		} catch {
			return false;
		}
	},
	async remove(key: string) {
		try {
			await AsyncStorage.removeItem(key);
			return true;
		} catch {
			return false;
		}
	},
};
