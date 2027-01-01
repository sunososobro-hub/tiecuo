// What the puffs of mist.ts do near trees (#1005). A puff is one flat card of pale fog: in the crown of a tree the leaves behind it
// turned white while those before it stayed dark, and some meters before a wood a few of them made a white ball against the dark
// crowns. Both looked like leaves that hang in the air. So there are none in a wood, and before one they lie low on the ground. It asks
// the same picture the wood is planted by (`BuiltUpLand`), some times for each corner of a puff and never for a pixel.

interface Ring {
	reach: number;
	places: number;
}

/** Meters around the middle of a puff that are looked at, and at how many places. A puff reaches 6 m to each side, a crown up to 3 m out of its wood */
const Inner: Ring[] = [{reach: 4.5, places: 4}, {reach: 9, places: 8}];
/** From so far away a puff still stands before the wood for somebody in the yard beside it */
const Outer: Ring[] = [{reach: 17, places: 8}, {reach: 27, places: 8}];
/** Meters to the nearest open place (forestRoom.ts). All open land has about -1, however far the wood is: only what is more than 0 is wood */
export const [WoodFrom, WoodTo] = [0, 2.5];
/** With so many places in the wood it is there in full */
export const Enough = 2;
/** What is left of the height of a puff before a wood, of its middle and of itself: below the crowns */
export const Lying = {middle: 0.15, size: 0.5};

const toPlaces = (rings: Ring[]): [number, number][] => rings.flatMap(({reach, places}) => (
	Array.from({length: places}, (_, i): [number, number] => {
		const turn = (i + 0.5) / places * Math.PI * 2;

		return [Math.cos(turn) * reach, Math.sin(turn) * reach];
	})
));

/** Meters from the middle of a puff. Wood at the inner ones takes it away, at the outer ones it lays it down */
export const MistPlaces = {inner: [[0, 0], ...toPlaces(Inner)] as [number, number][], outer: toPlaces(Outer)};

const smooth = (from: number, to: number, x: number): number => {
	const t = Math.max(0, Math.min(1, (x - from) / (to - from)));

	return t * t * (3 - 2 * t);
};

/**
 * What the shader of mistWoodNodes.ts works out, for one place. roomAt: see forestRoom.ts
 * @returns share: how much of a puff is there, 0 in and beside a wood; low: 1 where it lies on the ground, 0 in the open
 */
export function getMistWood(roomAt: (dx: number, dz: number) => number): {share: number; low: number} {
	const count = (places: [number, number][]): number => (
		places.reduce((sum, [dx, dz]) => sum + smooth(WoodFrom, WoodTo, roomAt(dx, dz)), 0)
	);
	const inner = count(MistPlaces.inner);

	return {share: 1 - smooth(0, Enough, inner), low: smooth(0, Enough, inner + count(MistPlaces.outer))};
}
