import {joinRanges} from "~/app/three/drawParts";
import type {RingBlock} from "~/app/three/ringGrid";

/** Only neighbours are drawn at once: a block costs the graphics card more than one draw more of the same mesh */
const Neighbours = 1;
/** Lower and higher than any land on the map, stretched as Mercator does. Meters. Heights change while one walks: the sides of the picture leave out enough */
const Lowest = -300;
const Highest = 5500;

/**
 * The parts of the ground that can be seen. It lies all around the camera, and a person looks at a quarter of it: the rest was sent through
 * the graphics card in every frame for nothing, on a phone a quarter of all triangles (#843)
 * @param origins south-west corners of the rings, in the coordinates of the planes
 * @param planes of the picture: x, y, z, distance, pointing in
 * @returns ranges for `DrawParts`
 */
export default function findSeenLand(blocks: RingBlock[], origins: {x: number; z: number}[], cellSizes: number[], planes: number[][]): number[] {
	return joinRanges(blocks.filter(({ring, x, z, size}) => {
		const cell = cellSizes[ring];
		// one more on each side: a ring moves along with the camera in steps
		const [left, right] = [origins[ring].x + (x - 1) * cell, origins[ring].x + (x + size + 1) * cell];
		const [top, bottom] = [origins[ring].z + (z - 1) * cell, origins[ring].z + (z + size + 1) * cell];

		return planes.every(([a, b, c, d]) => a * (a > 0 ? right : left) + b * (b > 0 ? Highest : Lowest) + c * (c > 0 ? bottom : top) + d >= 0);
	}), Neighbours);
}
