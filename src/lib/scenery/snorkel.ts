import * as config from "~/resources/config.json";
import {toIsland} from "~/lib/scenery/island";

// The numbers of snorkelling (#1032, #1208), and where the east reef of the island is, with its garden (#1118). All are
// in `scenery.snorkel` of src/resources/config.json; the reef line is in the island's own meters

export const SnorkelConfig = (config as unknown as {scenery: {snorkel: {
	reef: number[][]; reach: number; wadePace: number; swimPace: number; swim: Record<string, number | boolean>;
	/** Where one comes to the beach of 綠島 (#1208) */
	start: {lat: number; lon: number; yaw: number};
	/** The sea of the rest of the map (lib/scenery/sea.ts): meters of water by meters from the land, and the deepest with a reef */
	sea: {profile: number[][]; reefDepth: number};
	/** The model of each kind of life under water, a name of `models`; empty: the stand-in of three/reef/standIns.ts, and for the turtle none */
	life: Record<'coral' | 'fan' | 'tube' | 'barrel' | 'grass' | 'rock' | 'fish' | 'manta' | 'turtle', string>;
	/** The world under water where there is WebGPU (abyssal-garden/, #1118): where one comes in and the point looked at, in its own meters; seconds to wait for it;
	 * meters from the water at which it is made ready and let go of again */
	garden: {on: boolean; enter: number[]; seconds: number; near: number; far: number};
};};}).scenery.snorkel;

/** The island's own meters from the reef line */
export function getReefDistance(x: number, z: number): number {
	const {reef} = SnorkelConfig;
	let least = Infinity;

	for (let i = 1; i < reef.length; i++) {
		const [ax, az] = reef[i - 1];
		const [dx, dz] = [reef[i][0] - ax, reef[i][1] - az];
		const share = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));

		least = Math.min(least, Math.hypot(x - ax - dx * share, z - az - dz * share));
	}

	return least;
}

/** Mercator meters, as everything that walks */
export function isSnorkelPlace(x: number, z: number): boolean {
	const at = toIsland(x, z);

	return getReefDistance(at.x, at.z) <= SnorkelConfig.reach;
}

/** Whether the sea at this place has the garden under water (#1226). `islandFloor`: the bottom by the heights of 雲蓮島,
 * null off its map. On its map only the east reef has it; every other sea has it */
export const hasGarden = (x: number, z: number, islandFloor: number | null): boolean =>
	islandFloor === null || isSnorkelPlace(x, z);
