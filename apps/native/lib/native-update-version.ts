export function isNewerVersionCode(
	available: number,
	installed: string | null,
) {
	const installedCode =
		installed && /^\d+$/.test(installed) ? Number(installed) : Number.NaN;
	return (
		Number.isSafeInteger(available) &&
		Number.isSafeInteger(installedCode) &&
		installedCode > 0 &&
		available > installedCode
	);
}
