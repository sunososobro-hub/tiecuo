// Which squares have a slope too steep for plants (`bank.ts`). Each answer reads the height dozens of times, and all of them age at the
// same moment: measured again at once they stop a frame. With a budget a few are measured in each frame, the others keep the old answer
export interface SteepSquares {
	/** Null: never measured, and no time for it in this frame */
	get(key: string, measure: () => boolean): boolean | null;
	/** The ground has changed: every answer is to be measured again */
	age(): void;
	/** A new frame, a new budget */
	step(): void;
}

/** With a budget the old answers stay until they are measured again, so there is a most */
const Most = 6000;

/**
 * @param keepFor milliseconds until an answer is measured again
 * @param budget milliseconds of measuring in one frame; 0: no limit, and `age` forgets all
 */
export default function createSteepSquares(keepFor: number, budget: number, now: () => number = (): number => performance.now()): SteepSquares {
	const squares: Map<string, {isSteep: boolean; at: number}> = new Map();
	let spent = 0;

	return {
		get: (key, measure): boolean | null => {
			const known = squares.get(key);
			const start = now();

			if (known && start - known.at <= keepFor) {
				return known.isSteep;
			}

			if (budget > 0 && spent >= budget) {
				return known ? known.isSteep : null;
			}

			const isSteep = measure();
			spent += now() - start;

			if (squares.size >= Most) {
				squares.clear();
			}

			squares.set(key, {isSteep, at: start});

			return isSteep;
		},
		age: (): void => {
			if (budget > 0) {
				squares.forEach(square => square.at = -Infinity);
			} else {
				squares.clear();
			}
		},
		step: (): void => {
			spent = 0;
		}
	};
}
