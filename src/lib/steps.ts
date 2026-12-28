// Work written as a generator that gives way after every little piece: done at once, or a few milliseconds in each frame

/** All of it now */
export function finish<T>(steps: Generator<void, T>): T {
	for (;;) {
		const {done, value} = steps.next();

		if (done) {
			return value as T;
		}
	}
}

/** At least one step, then on until the time is up. Null while there is more to do */
export function advance<T>(steps: Generator<void, T>, ms: number): {value: T} | null {
	const until = performance.now() + ms;

	do {
		const {done, value} = steps.next();

		if (done) {
			return {value: value as T};
		}
	} while (performance.now() < until);

	return null;
}
