import type WalkCollision from "./WalkCollision";
import {getTempleStep, getTempleWalls, TempleScale} from "~/lib/scenery/temple";

/** Meters the ground may move before the walls are put up again */
const Settled = 0.05;

/**
 * The walls and the floor of the temple (#1033) for the walking person, to call with the ground under its middle as it is
 * now. The temple loads from far off, where that ground is still coarse, and the leveled one comes later with the map
 * tiles: a height kept from the first time leaves the floor out of reach and the walls under the feet
 */
export default function createTempleGround(
	collision: WalkCollision, center: {x: number; z: number}, tileSize: number
): (ground: number) => void {
	const half = tileSize / 2;
	let now: number = null;
	let built: number = null;
	let walls: any = null;

	collision.floors.push((x, z) => {
		const step = getTempleStep((x - center.x) / TempleScale, (z - center.z) / TempleScale);

		return step === null || now === null ? null : now + step * TempleScale;
	});

	return (ground: number): void => {
		now = ground;

		if (built !== null && Math.abs(ground - built) < Settled) {
			return;
		}

		if (walls) {
			collision.solids.splice(collision.solids.indexOf(walls), 1);
		}

		const positions = getTempleWalls(-0.5, 4).map((value, i) => (
			value * TempleScale + (i % 3 === 1 ? ground : half)
		));

		// a new object: the grid of walls is kept by the object it was made of
		walls = {
			position: {x: center.x - half, z: center.z - half},
			extrudedMesh: {positions: new Float32Array(positions)},
			instanceBuffers: new Map()
		};
		collision.solids.push(walls);
		built = ground;
	};
}
