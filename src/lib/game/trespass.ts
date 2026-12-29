// Walking into a home where somebody is in (#14): told to leave, told again, then put out and the door locked.
// Who lives there is in the book of households; how patient they are goes with whether they are careful (#24). Pure data. 估.

/** 估：進門後幾秒開口、幾秒講重話、幾秒被趕出去。謹慎的人忍得比較短 */
const Patience = {
	easy: {ask: 0.6, warn: 6, out: 11},
	careful: {ask: 0.2, warn: 3, out: 6}
};

/** 估：趁門還沒關好又鑽回來的，幾秒後再趕一次 */
const SlipIn = 1;

export const TrespassLines = {
	easy: {
		ask: ['欸，你哪位？這裡是我家喔。', '走錯間了啦，出去出去。', '沒有開店喔，你要找誰？'],
		warn: ['叫你出去是聽不懂喔？', '再不走我要趕人了。', '我講第二次了，出去。']
	},
	careful: {
		ask: ['不要過來！你怎麼進來的？', '站住，出去，現在就出去。', '你有沒有被咬？出去！'],
		warn: ['最後一次，出去！', '不要逼我動手。', '再靠近一步試試看！']
	}
};

export type Manner = keyof typeof Patience;
export type Reaction = 'ask' | 'warn' | 'out';

export interface Trespass {
	manner: Manner;
	/** Seconds spent inside */
	inside: number;
	/** What they have said so far; from the first word on they lock up behind whoever leaves */
	reached: Exclude<Reaction, 'out'> | null;
}

export const createTrespass = (manner: Manner): Trespass => ({manner, inside: 0, reached: null});

const Order: Reaction[] = ['ask', 'warn', 'out'];

/** Some time spent inside; time outside does not count. The next thing they do, or null */
export function passTrespass(trespass: Trespass, seconds: number): Reaction | null {
	trespass.inside += seconds;

	const next = Order[trespass.reached ? Order.indexOf(trespass.reached) + 1 : 0];

	if (!next || trespass.inside < Patience[trespass.manner][next]) {
		return null;
	}

	if (next === 'out') {
		// who slips back in under the falling shutter has had all the words already
		Object.assign(trespass, {reached: 'warn', inside: Patience[trespass.manner].out - SlipIn});
	} else {
		trespass.reached = next;
	}

	return next;
}

/** Who opens their mouth: the first who is at home. Null when nobody is */
export const whoIsHome = <T extends {id: string}>(residents: T[], isAway: (id: string) => boolean): T | null => (
	residents.find(({id}) => !isAway(id)) ?? null
);
