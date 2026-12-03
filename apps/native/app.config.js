const { existsSync } = require("node:fs");
const { join } = require("node:path");

// EAS file secrets resolve to a local file path during the Android build.
module.exports = ({ config }) => {
	const googleServicesFile =
		process.env.GOOGLE_SERVICES_JSON ??
		(existsSync(join(__dirname, "google-services.json"))
			? "./google-services.json"
			: config.android.googleServicesFile);
	return {
		...config,
		ios: {
			...config.ios,
			bundleIdentifier:
				process.env.IOS_BUNDLE_IDENTIFIER ??
				config.ios?.bundleIdentifier ??
				config.android.package,
		},
		android: { ...config.android, googleServicesFile },
	};
};
