export function createNavigationGuard(cooldownMs = 700) {
	let lastKey = "";
	let lastAt = 0;
	return {
		shouldNavigate(key: string, now = Date.now()) {
			if (key === lastKey && now - lastAt < cooldownMs) return false;
			lastKey = key;
			lastAt = now;
			return true;
		},
		reset() {
			lastKey = "";
			lastAt = 0;
		},
	};
}
