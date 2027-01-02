import type Tile from "~/app/objects/Tile";
import {getReach} from "~/app/world/fittings/isOnCutWall";
import {FittingKind, isOnRoof} from "~/lib/tile-processing/tile3d/fittings";
import {getHouseHeight, HouseDepth, HouseRecipes, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

/** A townhouse: the middle of its front, which way it looks, and its size. Map units */
export interface HouseBox {
	x: number;
	z: number;
	sin: number;
	cos: number;
	half: number;
	depth: number;
	top: number;
}

interface Hung {
	kind: FittingKind;
	/** On the map, as the boxes are */
	x: number;
	y: number;
	z: number;
	rotation: number;
	wider: number;
}

/** So far out of its wall a thing is looked at, meters: the wall of the townhouse is a few centimeters before the one it hangs on */
const Before = 0.02;
/** A little of its edge may be behind the corner of a house */
const Inset = 0.9;

export function readHouseBoxes({instanceBuffers, position}: Pick<Tile, 'instanceBuffers' | 'position'>): HouseBox[] {
	return Array.from(instanceBuffers).filter(([type]) => /^house\d+$/.test(type)).flatMap(([type, {rawLOD0}]) => (
		Array.from({length: rawLOD0.length / 5}, (_, i) => {
			const [x, y, z, scale, rotation] = rawLOD0.subarray(i * 5, i * 5 + 5);

			return {
				x: position.x + x, z: position.z + z, sin: Math.sin(rotation), cos: Math.cos(rotation), half: HouseWidth / 2 * scale,
				depth: HouseDepth * scale, top: y + getHouseHeight(HouseRecipes[+type.slice(5)]) * scale
			};
		})
	));
}

export const isNearHouse = ({x, z, depth}: HouseBox, px: number, pz: number, reach: number): boolean => (
	Math.abs(x - px) < reach + depth && Math.abs(z - pz) < reach + depth
);

/**
 * Does a thing on a plain block hang behind the wall of a townhouse that stands in the same place (#1330). On the map a house is in every
 * tile it reaches into, and each makes a block or townhouses of it by itself: of a window only the edge of its frame would show
 */
export default function isBehindHouse({kind, x, y, z, rotation, wider}: Hung, houses: readonly HouseBox[], scale: number): boolean {
	const [nx, nz] = [Math.sin(rotation), Math.cos(rotation)];
	const [half, out] = isOnRoof(kind) ? [0, 0] : [getReach(kind)[0] * wider * Inset * scale, Before * scale];

	return houses.some(house => {
		// Without one of its storeys the rest of a pipe would hang in the air
		if (!isNearHouse(house, x, z, half) || y > house.top && kind !== 'pipe') {
			return false;
		}

		return [-half, 0, half].some(side => {
			const [dx, dz] = [x + nx * out + nz * side - house.x, z + nz * out - nx * side - house.z];
			const along = dx * house.sin + dz * house.cos;

			return Math.abs(dx * house.cos - dz * house.sin) < house.half && along < 0 && along > -house.depth;
		});
	});
}
