import { nativeApplicationVersion, nativeBuildVersion } from "expo-application";

/** Short human-readable label for the APK build running on this device. */
export function getUpdateLabel(): string {
	try {
		const version = nativeApplicationVersion
			? `Wave ${nativeApplicationVersion}`
			: "Wave";
		const build = nativeBuildVersion
			? `${version} (${nativeBuildVersion})`
			: version;
		return `${build} · Embedded build`;
	} catch {
		return "Update unknown";
	}
}
