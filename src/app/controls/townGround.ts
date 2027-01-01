import type WalkCollision from "./WalkCollision";
import {IslandScale, toIsland, toMap} from "~/lib/scenery/island";
import {Area, getFloor, getWalls} from "~/lib/scenery/town";

/** The floors and walls of an area of the town (#1194) for the walking person. Their heights are above the sea, whatever the ground does */
export default function addTownGround(collision: WalkCollision, area: Area, tileSize: number): void {
	const half = tileSize / 2;
	const [x0, z0, x1, z1] = area.box;
	const center = toMap((x0 + x1) / 2, (z0 + z1) / 2);

	collision.floors.push((x, z) => {
		const at = toIsland(x, z);
		const floor = getFloor(area, at.x, at.z);

		return floor === null ? null : floor * IslandScale;
	});
	// they are looked for as those of a tile are, from its corner on
	collision.solids.push({
		position: {x: center.x - half, z: center.z - half},
		extrudedMesh: {positions: new Float32Array(getWalls(area, center).map((value, i) => value + (i % 3 === 1 ? 0 : half)))},
		instanceBuffers: new Map()
	});
}
