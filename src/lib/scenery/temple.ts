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
	/** Scaled to this many meters high */
	height?: number;
	size?: number[];
	/** Too small to be seen from far off */
	small?: boolean;
}

export interface TemplePlace {
	item: string;
	at: number[];
	/** Radians about the upright, and leaning back */
	ry?: number;
	tilt?: number;
	/** One number, or [x, y, z] of the model's own axes */
	scale?: number | number[];
	/** Whose kneeling cushion, burner or sticks: before which of the four */
	deity?: string;
	/** Only when `statues` says so */
	when?: 'standee' | 'model';
}

export interface TempleBox {
	x0: number;
	z0: number;
	x1: number;
	z1: number;
}

export const TempleConfig = config as unknown as {
	site: {x: number; z: number; level: number; halfX: number; halfZ: number; blend: number};
	/** How the four are shown: their pictures, or the statues of the library */
	statues: 'standee' | 'model';
	/** Degrees the pictures of the four turn after whoever looks */
	turn: number;
	/** Meters from the middle within which the near and the mid copies are drawn */
	lod: {near: number; mid: number};
	/** What can be stood on: steps are floors too */
	floors: (TempleBox & {y: number})[];
	/** Inside the main hall, and inside the wall of the yard */
	hall: TempleBox;
	yard: TempleBox;
	files: Record<string, TempleItem>;
	place: TemplePlace[];
	worship: {
		deities: Record<string, string>;
		/** Meters from a cushion within which one can worship */
		near: number;
		/** Meters behind the cushion where one stands, and how far up (negative) and down one looks, radians */
		standBack: number;
		lookAtStatue: number;
		lookDown: number;
		/** The moon blocks are drawn larger than they are, to be read on a phone */
		blockScale: number;
		sounds: Record<'bell' | 'jiao' | 'lot', {path: string; volume: number; rate: number}>;
		incenseSeconds: number;
	};
	colliders: (TempleBox | {x: number; z: number; r: number})[];
};

/** What is put where, with the four as `statues` says */
export const getTemplePlaces = (statues: string = TempleConfig.statues): TemplePlace[] => (
	TempleConfig.place.filter(({when}) => !when || when === statues)
);

export const isInBox = (box: TempleBox, x: number, z: number): boolean => x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1;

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

/** Its own meters above the ground at a place of its own meters, the steps included. Null off every floor */
export function getTempleStep(x: number, z: number): number | null {
	let height: number = null;

	for (const floor of TempleConfig.floors) {
		if (isInBox(floor, x, z) && (height === null || floor.y > height)) {
			height = floor.y;
		}
	}

	return height;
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
