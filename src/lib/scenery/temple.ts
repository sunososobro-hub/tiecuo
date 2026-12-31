import * as config from "~/resources/reserved/temple/temple.json";
import {IslandScale, toIsland, toMap} from "~/lib/scenery/island";

// Where the temple of the island stands (#1033), and what of it can be stood on and walked into. All numbers are in
// src/resources/reserved/temple/temple.json. Its own meters: +x to the right of somebody looking at its front, +z to the
// front. It faces the harbor in the east, so its x goes to the north and its z to the east: the same as on the map

export interface TempleItem {
	file?: string;
	/** A model of the library, by its name in `modelSlots.json` */
	slot?: string;
	type?: string;
	height?: number;
	size?: number[];
}

export interface TemplePlace {
	item: string;
	at: number[];
	tilt?: number;
	scale?: number;
	/** Of a kneeling cushion: before whom it lies */
	deity?: string;
}

export const TempleConfig = config as unknown as {
	site: {x: number; z: number; level: number; halfX: number; halfZ: number; blend: number};
	floor: {y: number; x0: number; x1: number; z0: number; z1: number; steps: number; stepDepth: number};
	files: Record<string, TempleItem>;
	place: TemplePlace[];
	worship: {
		deities: Record<string, string>;
		/** Meters from a cushion within which one can worship */
		near: number;
		sounds: Record<'bell' | 'jiao' | 'lot', {path: string; volume: number; rate: number}>;
		incenseSeconds: number;
	};
	colliders: ({x0: number; z0: number; x1: number; z1: number} | {x: number; z: number; r: number})[];
};

export const getTempleCenter = (): {x: number; z: number} => toMap(TempleConfig.site.x, TempleConfig.site.z);
export const TempleScale = IslandScale;

/** The ground is made level under the temple, and runs into the land around it over `blend` meters */
export function levelForTemple(x: number, z: number, height: number): number {
	const {site} = TempleConfig;
	const at = toIsland(x, z);
	const outside = Math.hypot(Math.max(0, Math.abs(at.x - site.x) - site.halfX), Math.max(0, Math.abs(at.z - site.z) - site.halfZ));

	if (!(outside < site.blend)) {
		return height;
	}

	const share = outside / site.blend;

	return site.level + (height - site.level) * share * share * (3 - 2 * share);
}

/** Its own meters above the ground at a place of its own meters, the front steps included. Null off the platform */
export function getTempleStep(x: number, z: number): number | null {
	const {y, x0, x1, z0, z1, steps, stepDepth} = TempleConfig.floor;

	if (x < x0 || x > x1 || z < z0) {
		return null;
	}

	if (z <= z1) {
		return y;
	}

	const step = Math.ceil((z - z1) / stepDepth);

	return step < steps ? y * (steps - step) / steps : null;
}

/** Upright walls around everything that is in the way, as triangles: its own meters, from `bottom` to `top` */
export function getTempleWalls(bottom: number, top: number): number[] {
	const positions: number[] = [];

	for (const collider of TempleConfig.colliders) {
		const ring: number[][] = 'r' in collider ?
			Array.from({length: 8}, (_, i) => [
				collider.x + Math.cos(i * Math.PI / 4) * collider.r, collider.z + Math.sin(i * Math.PI / 4) * collider.r
			]) :
			[[collider.x0, collider.z0], [collider.x1, collider.z0], [collider.x1, collider.z1], [collider.x0, collider.z1]];

		ring.forEach(([ax, az], i) => {
			const [bx, bz] = ring[(i + 1) % ring.length];

			positions.push(ax, bottom, az, bx, bottom, bz, bx, top, bz, ax, bottom, az, bx, top, bz, ax, top, az);
		});
	}

	return positions;
}
