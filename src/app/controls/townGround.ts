import type WalkCollision from "./WalkCollision";
import {IslandRise, toIsland, toMap} from "~/lib/scenery/island";
import {Area, getFloor, getWalls} from "~/lib/scenery/town";

/** One floor lies nowhere over another there, and whoever got off a high edge has to come up again and not walk on under the paving. Meters */
const Reach = 3.5;
/** The planks along the cliffs stand this high, and whoever stepped off them finds no other way up there. Meters */
const WayReach = 20;
/** Who walks on the mountain is not drawn into the cave below. Meters */
const UnderReach = 2.2;

/** What is in the way in an area, for `solids` of the collision */
export function buildWalls({box: [x0, z0, x1, z1], solids}: Pick<Area, 'box' | 'solids'>, tileSize: number): WalkCollision['solids'][0] {
	const half = tileSize / 2;
	const center = toMap((x0 + x1) / 2, (z0 + z1) / 2);

	// they are looked for as those of a tile are, from its corner on
	return {
		position: {x: center.x - half, z: center.z - half},
		extrudedMesh: {positions: new Float32Array(getWalls({solids}, center).map((value, i) => value + (i % 3 === 1 ? 0 : half)))},
		instanceBuffers: new Map()
	};
}

/** The floors and walls of an area of the town (#1194) for the walking person. Their heights are above the sea, whatever the ground does */
export default function addTownGround(collision: WalkCollision, area: Area, tileSize: number): void {
	const getHeight: WalkCollision['floors'][0] = (x, z) => {
		const at = toIsland(x, z);
		const floor = getFloor(area, at.x, at.z);

		return floor === null ? null : floor * IslandRise;
	};

	getHeight.reach = area.under ? UnderReach : area.ways && !area.laid ? WayReach : Reach;
	(area.under ? collision.beds : collision.floors).push(getHeight);
	collision.solids.push(buildWalls(area, tileSize));
}
