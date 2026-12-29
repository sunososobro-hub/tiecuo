// Which scream of the living (#773): different ones for being found, chased and bitten, by sex, never the same twice
// in a row and not all at once. The names are files of the library's base/sfx/scream (stand-ins, see the issue)
export type Cry = 'found' | 'chase' | 'bitten';

export const ScreamNames = (['found', 'chase', 'bitten'] as Cry[]).flatMap(cry => (
	['f', 'm'].flatMap(sex => [1, 2].map(take => `${cry}_${sex}_${take}`))
));

/** Seconds between two screams of a chase; being found or bitten is always heard */
const ChaseGap = 2.5;

export function createScreams(random: () => number = Math.random): (cry: Cry, isFemale: boolean, time: number) => string | null {
	const last: Record<string, number> = {};
	let chased = -ChaseGap;

	return (cry, isFemale, time) => {
		if (cry === 'chase') {
			if (time - chased < ChaseGap) {
				return null;
			}

			chased = time;
		}

		const bank = `${cry}_${isFemale ? 'f' : 'm'}`;
		// two takes of each: the other one, the first time either
		const take = last[bank] ? 3 - last[bank] : random() < 0.5 ? 1 : 2;
		last[bank] = take;

		return `${bank}_${take}`;
	};
}
