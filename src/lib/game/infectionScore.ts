// The zombie list (#801): how many the player infected with his own mouth first (#868), then the shorter time, folded into the one number partmoor's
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
 * Own bites come one at a time, `Rules.bitePause` (0.7 s) apart; less is asked for, so that another of the player's
 * moves (the tongue, #788) may follow a bite closely
 */
const SecondsEach = 0.5;

export const fastestSeconds = (infected: number): number => Math.floor(Math.max(0, infected - 1) * SecondsEach);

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

/** A new list since only own bites count (#868): the scores of the earlier lists stay in the database, unshown */
export const BoardGame = 'tiecuo-infect-mine';
