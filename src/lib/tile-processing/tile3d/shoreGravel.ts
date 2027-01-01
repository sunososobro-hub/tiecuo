import type {Coast} from "../../../../mapmoor/earthworks";

// Shingle on the land between a road and the sea where the map says nothing about it (#780, rule 4 of #1018). Where it goes by what the map
// draws is mapmoor's `shore` rule (docs/neighbours.md there); only the game has the heights, which tell the sea from a pond and a beach from a cliff

/** 0 to 1: from this much of the sea on, the water beside a place is the sea (`Coast.getSea`) */
const LeastSea = 0.5;
/** Land higher above the sea than this is a cliff or a hill, not a beach. Meters */
const Highest = 8;

/** Of a place in units of the tile, which are `scale` to a meter */
export default function isShingle(coast: Pick<Coast, 'getSea' | 'getHeight'>, scale: number): (x: number, z: number) => boolean {
	return (x, z) => coast.getSea(x, z) >= LeastSea && coast.getHeight(x, z) <= Highest * scale;
}
