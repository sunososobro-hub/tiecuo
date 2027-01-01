import * as config from "~/resources/reserved/temple/temple.json";
import {IslandScale, toIsland, toMap} from "~/lib/scenery/island";

// What is worshipped with at the temple of the island (#1033), and where it stands. All numbers are in
// src/resources/reserved/temple/temple.json. Its own meters: +x to the right of somebody looking at its front, +z to the
// front, which faces the south, so they lie as the island's own do. The building around it belongs to the town (town.ts, #1194)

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
	/** So much taller again, with the same width: a table whose top meets what stands on it */
	stretch?: number;
	/** Of a kneeling cushion: before whom it lies */
	deity?: string;
}

export const TempleConfig = config as unknown as {
	/** On the island; `y` above the sea */
	site: {x: number; y: number; z: number};
	floor: {y: number; x0: number; x1: number; z0: number; z1: number};
	files: Record<string, TempleItem>;
	place: TemplePlace[];
	worship: {
		deities: Record<string, string>;
		/** Meters from a cushion within which one can worship */
		near: number;
		sounds: Record<'bell' | 'jiao' | 'lot', {path: string; volume: number; rate: number}>;
		incenseSeconds: number;
	};
};

const {site} = TempleConfig;

/** In the world: its front looks along -x, to the south */
export const TemplePose = {...toMap(site.x, site.z), y: site.y * IslandScale, turn: -Math.PI / 2, scale: IslandScale};

export const toTemple = (x: number, z: number): {x: number; z: number} => {
	const at = toIsland(x, z);

	return {x: at.x - site.x, z: at.z - site.z};
};

export const fromTemple = (x: number, z: number): {x: number; z: number} => toMap(x + site.x, z + site.z);
