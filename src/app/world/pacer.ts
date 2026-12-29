/** Milliseconds in each frame; a tenth of a slow one, up to the most */
const SliceTime = 4;
const SliceTimeMost = 40;

const nextFrame = (): Promise<void> => new Promise(resolve => {
	requestAnimationFrame(() => resolve());
	// a hidden page has no frames
	setTimeout(resolve, 100);
});

/** For long work that nobody waits for: `await pace()` between two pieces of it gives the frame back once its share is used up */
export default function createPacer(): () => Promise<void> {
	let since = performance.now();
	let slice = SliceTime;

	return async () => {
		if (performance.now() - since > slice) {
			const start = since;

			await nextFrame();
			since = performance.now();
			slice = Math.max(SliceTime, Math.min((since - start) / 10, SliceTimeMost));
		}
	};
}
