// Which of the two convenience stores stands there (#183)

/** `a` has warm colors, `b` cool ones */
export type StoreFront = 'a' | 'b';

/** The two big chains each always get the same colors, so that they can be told apart; others are split by their id */
export function getStoreFront(tags: Record<string, string>, id: number): StoreFront {
	const names = [tags.brand, tags['brand:en'], tags.name, tags['name:en'], tags.operator].join(' ');

	if (/7\s*-?\s*(eleven|11)|統一超商/i.test(names)) {
		return 'a';
	}

	if (/全家|family\s*-?\s*mart/i.test(names)) {
		return 'b';
	}

	return id % 2 === 0 ? 'a' : 'b';
}
