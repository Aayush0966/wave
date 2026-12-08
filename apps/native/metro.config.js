// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require("expo/metro-config");
const { FileStore } = require("metro-cache");
const { withNativeWind } = require("nativewind/metro");
const path = require("node:path");

const defaultConfig = getDefaultConfig(__dirname);
// @wave/ui ships Lottie files alongside its images.
defaultConfig.resolver.assetExts.push("lottie");

const config = withTurborepoManagedCache(
	withNativeWind(defaultConfig, {
		input: "./global.css",
		configPath: "./tailwind.config.js",
	}),
);

config.resolver.unstable_enablePackageExports = true;

// Leave native modules unevaluated until the screen or action that needs them.
const getTransformOptions = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = async (
	entries,
	options,
	dependencies,
) => {
	const result = await getTransformOptions(entries, options, dependencies);
	if (options.platform !== "android" && options.platform !== "ios")
		return result;
	return {
		...result,
		transform: { ...result.transform, inlineRequires: true },
	};
};

// The app pins the React that Expo's native runtime was built with, while web uses a newer one.
// Shared packages would otherwise pick up the root copy, putting two Reacts in the bundle.
const singletons = ["react", "react-dom"];
const appOrigin = path.join(__dirname, "package.json");
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
	const singleton = singletons.some(
		(name) => moduleName === name || moduleName.startsWith(`${name}/`),
	);
	const next = resolveRequest ?? context.resolveRequest;
	return next(
		singleton ? { ...context, originModulePath: appOrigin } : context,
		moduleName,
		platform,
	);
};

module.exports = config;

/**
 * Move the Metro cache to the `.cache/metro` folder.
 * If you have any environment variables, you can configure Turborepo to invalidate it when needed.
 *
 * @see https://turbo.build/repo/docs/reference/configuration#env
 * @param {import('expo/metro-config').MetroConfig} config
 * @returns {import('expo/metro-config').MetroConfig}
 */
function withTurborepoManagedCache(config) {
	config.cacheStores = [
		new FileStore({ root: path.join(__dirname, ".cache/metro") }),
	];
	return config;
}
