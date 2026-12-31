import {BridgeSegment, PieceFlags} from "~/lib/tile-processing/tile3d/bridges";

// The decks that hang from cables (#1160), each put together again from its segments. Knows nothing of the game, meant to move to
// mapmoor with `bridges.ts`

/** One bridge from bank to bank, in the numbers of its segments */
export interface HungDeck {
	/** x, height and z of each bend */
	points: [number, number, number][];
	half: number;
}

const getKey = (x: number, z: number): string => `${x} ${z}`;

/**
 * @param low an end this little above the ground is a bank. One that is higher, with no other bridge to go on to, is cut there
 * because the next tile is not here: nothing is said of that bridge yet, or its towers would wander about while the map comes in
 */
export default function getHungDecks(segments: BridgeSegment[], low: number): HungDeck[] {
	const ends = new Map<string, BridgeSegment[]>();
	const others = new Set<string>();

	for (const segment of segments) {
		for (const key of [getKey(segment.ax, segment.az), getKey(segment.bx, segment.bz)]) {
			if (segment.flags & PieceFlags.Hung) {
				ends.set(key, [...(ends.get(key) ?? []), segment]);
			} else if (segment.flags & PieceFlags.Foot) {
				others.add(key);
			}
		}
	}

	const decks: HungDeck[] = [];
	const seen = new Set<BridgeSegment>();

	for (const [start, [first, ...more]] of ends) {
		if (more.length || seen.has(first)) {
			continue;
		}

		const points: HungDeck['points'] = [];
		const rises: number[] = [];
		let half = 0;
		let isFork = false;
		let key = start;
		let segment = first;

		while (segment) {
			const isForward = getKey(segment.ax, segment.az) === key;
			const {ax, ay, az, bx, by, bz, riseA, riseB} = segment;
			const [from, to]: HungDeck['points'] = isForward ? [[ax, ay, az], [bx, by, bz]] : [[bx, by, bz], [ax, ay, az]];

			if (!points.length) {
				points.push(from);
				rises.push(isForward ? riseA : riseB);
			}

			points.push(to);
			rises.push(isForward ? riseB : riseA);
			half = Math.max(half, segment.half);
			seen.add(segment);
			key = getKey(to[0], to[2]);

			const here = ends.get(key);

			isFork ||= here.length > 2;
			segment = here.find(other => !seen.has(other));
		}

		const isEnd = (rise: number, at: string): boolean => rise <= low || others.has(at);

		if (!isFork && isEnd(rises[0], start) && isEnd(rises[rises.length - 1], key)) {
			decks.push({points, half});
		}
	}

	return decks;
}
