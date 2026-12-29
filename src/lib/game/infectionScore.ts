// The zombie list (#801): how many were infected first, then the shorter time, folded into the one number partmoor's
// board sorts by. Used by the page and by the server (functions/api/board.js): no DOM here

/** The living of the whole island, the same as `People` of island.ts (tested) */
export const MostInfected = 2000;
const Span = 1e6;

export const toScore = (infected: number, seconds: number): number =>
	infected * Span + (Span - 1 - Math.min(Span - 1, Math.max(0, Math.floor(seconds))));

export const fromScore = (score: number): {infected: number; seconds: number} => ({
	infected: Math.floor(score / Span), seconds: Span - 1 - score % Span
});

/**
 * [infected, seconds]: about half the time `stepIsland` takes, or less, when a herd of 100 sits in the fullest cell every
 * second (more than a game can do: the run gave 100:9 500:28 1000:51 1500:79 2000:213). Faster than this is not taken
 */
const Fastest: [number, number][] = [[1, 0], [100, 3], [500, 10], [1000, 16], [1500, 30], [2000, 100]];

export function fastestSeconds(infected: number): number {
	const i = Fastest.findIndex(([n]) => n >= infected);

	if (i <= 0) {
		return i === 0 ? 0 : Fastest[Fastest.length - 1][1];
	}

	const [[a, s], [b, t]] = [Fastest[i - 1], Fastest[i]];

	return Math.floor(s + (t - s) * (infected - a) / (b - a));
}

export const isPossible = (score: number): boolean => {
	if (!Number.isInteger(score)) {
		return false;
	}

	const {infected, seconds} = fromScore(score);

	return infected >= 1 && infected <= MostInfected && seconds >= fastestSeconds(infected);
};

const Rude = ['幹你', '幹您', '操你', '肏', '雞掰', '機掰', '靠北', '靠腰', '他媽', '你媽', '智障', '白痴', '白癡', '婊', '賤人', '屌', '懶叫', 'fuck', 'shit', 'bitch', 'cunt', 'nigger', 'nigga'];

export const isNameAllowed = (name: string): boolean => {
	const plain = name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

	return !Rude.some(word => plain.includes(word));
};

/** A new list since the goal became 2,000 (#817): the scores of the larger island stay in the database, unshown */
export const BoardGame = 'tiecuo-infect-2000';
