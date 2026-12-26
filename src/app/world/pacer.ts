const SliceTime = 4;

const nextFrame = (): Promise<void> => new Promise(resolve => {
	requestAnimationFrame(() => resolve());
	// a hidden page has no frames
	setTimeout(resolve, 100);
});

/** For long work that nobody waits for: `await pace()` between two pieces of it gives the frame back once 4 ms are used up */
export default function createPacer(): () => Promise<void> {
	let since = performance.now();

	return async () => {
		if (performance.now() - since > SliceTime) {
			await nextFrame();
			since = performance.now();
		}
	};
}
