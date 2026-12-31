import {FitFace} from "./scaredFace";

// Apart from scaredFace.ts: only webpack knows how to make a worker

/** 估：a face that has not come back by then will not; slow phones take well under a second */
const WaitMs = 8000;

export default function createFaceMaker(): {fit: FitFace; close: () => void} {
	const worker = new Worker(new URL('./faceWorker.ts', import.meta.url));
	const release = (globalThis as {partmoorSource?: string}).partmoorSource;
	let failed: Error = null;

	return {
		// one at a time
		fit: ({mesh, bones}): ReturnType<FitFace> => new Promise((resolve, reject) => {
			if (failed) {
				reject(failed);
				return;
			}

			const giveUp = (why: string): void => {
				clearTimeout(timer);
				failed = new Error(why);
				reject(failed);
			};
			const timer = setTimeout(() => giveUp('no face from the worker'), WaitMs);

			worker.onerror = (e): void => giveUp(e.message || 'the face worker stopped');
			worker.onmessage = ({data}): void => {
				clearTimeout(timer);
				resolve(data);
			};

			// copies of just these: a view into the whole model file would take that along
			const {position, normal, joints, weights, indices} = mesh;

			worker.postMessage({
				release,
				body: {
					mesh: {position: position.slice(), normal: normal.slice(), joints: joints.slice(), weights: weights.slice(), indices: indices.slice()},
					bones
				}
			});
		}),
		close: (): void => worker.terminate()
	};
}
