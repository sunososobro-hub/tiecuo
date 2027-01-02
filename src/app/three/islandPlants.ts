import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import ControlsSystem from "~/app/systems/ControlsSystem";
import {limitShadows} from "~/app/three/bank";
import {isPhone} from "~/app/three/engineChoice";
import ForestParts, {AroundForest} from "~/app/three/forestParts";
import {groundHash} from "~/app/three/grassLand";
import type {ThreeContext} from "~/app/three/parts";
import loadPlantAssets from "~/app/three/plantAssets";
import {fetchReserved} from "~/app/three/sceneryModels";
import type {GLBGeometry} from "~/app/objects/models/parseGLB";
import {getLeafClear} from "~/app/three/sightClear";
import {getSizes, YardPlant} from "~/app/three/yards";
import {IslandRise, IslandScale, toMap} from "~/lib/scenery/island";
import {Area, readWood} from "~/lib/scenery/town";
import config from "~/resources/config.json";

// What grows on the island of the scenery mode (#1455): the plants of the woods and yards of the map, in the places the files of its
// areas give them. Which plant stands for which name in those files is `scenery.plants` of config.json

/** Which models, as often as their numbers say */
type Kinds = Record<string, number>;

interface IslandKind {
	/** Meters high where the files say scale 1 */
	height: number;
	as: Kinds;
	/** Those at least so many meters high are others: a garden tree blown up to the size of one in a wood looks like a toy */
	tall?: {from: number; as: Kinds};
	/** One for all that stand closer than this to each other, on a phone and elsewhere: leaves behind leaves are what costs most. Meters */
	apart?: number;
	phoneApart?: number;
	/** No higher than a person: seen from close by only, and leaning with the ground */
	low?: boolean;
	/** This much of the old model stays: a pattern for the names of the nodes which do not */
	without?: string;
}

export interface IslandPlantRules {
	/** How bright they are, 1 as their pictures */
	light: number;
	/** Meters: to where they are drawn with all branches, with fewer, and as crossed pictures; of the low ones too */
	levels: number[];
	lowLevels: number[];
	phoneLevels: number[];
	phoneLowLevels: number[];
	kinds: Record<string, IslandKind>;
}

const Rules = config.scenery.plants as unknown as IslandPlantRules;

/** What tools/scenery/greens.py found in the models of the trails: triangles to leave out, and the plants to stand there */
export interface Trail {
	far?: Gone;
	near?: Gone;
	props: Record<string, number[][]>;
}

/** Of the part with this number among those of `LeafPart`, which has so many triangles: from which one on how many are not drawn, and so on */
interface Gone {
	part: number;
	of: number;
	gone: number[];
}

/** The material in those models which the plants have */
const LeafPart = 'flat_plain';

/** So that no root looks out on uneven ground. Meters */
const Sink = 0.06;
/** The map: x to the north, z to the east; the island: x to the east, z to the south */
const Turn = -Math.PI / 2;
/** The slope is taken over so many meters to each side */
const Step = 0.8;
/** Squares in which the plants are looked up. The squares of `createForestAround` are made of whole ones. Meters */
const Cell = 16;
const Chunk = Cell * 3;
/** A shadow map this wide shows no tree by itself any more. Meters */
const WidestShadow = 260;
/** Pieces of plants that fit at once: near, far */
const Most = [14000, 5000];
/** Seconds before the files are asked for again */
const RetryAfter = 30;

/** Whether the model of this name is not drawn: a plant stands in its place */
export const isPlant = (slot: string): boolean => slot in Rules.kinds && !Rules.kinds[slot].without;

/** Of a model that is drawn together with a plant, which nodes the plant stands for */
export const getReplaced = (slot: string): string | undefined => Rules.kinds[slot]?.without;

/** The same of two shares every time, from a place */
const pick = (kinds: Kinds, lot: number): string => {
	const all = Object.entries(kinds);
	let rest = lot * all.reduce((sum, [, share]) => sum + share, 0);

	return (all.find(([, share]) => (rest -= share) < 0) ?? all[0])[0];
};

/**
 * @param places x, y, z, turn, scale of each name, in the meters of the island
 * @param sizes how high each model is at scale 1. One that did not come from the library grows nowhere
 * @returns Mercator meters: x to the north, z to the east
 */
export function growPlants(places: Record<string, number[][]>, sizes: Record<string, number>, {light, kinds} = Rules, onPhone: boolean = false): {big: YardPlant[]; low: YardPlant[]} {
	const grown: {big: YardPlant[]; low: YardPlant[]} = {big: [], low: []};

	for (const [slot, {height, as, tall, apart = 0, phoneApart = apart, low}] of Object.entries(kinds)) {
		const kept: number[][] = [];
		const room = onPhone ? phoneApart : apart;

		for (const [x, y, z, turn, scale] of places[slot] ?? []) {
			if (room && kept.some(([px, pz]) => Math.hypot(x - px, z - pz) < room)) {
				continue;
			}

			kept.push([x, z]);

			const random = (n: number): number => groundHash(Math.round(x * 100) + n * 7919, Math.round(z * 100) - n * 6101);
			const high = height * scale;
			const kind = pick(tall && high >= tall.from ? tall.as : as, random(1));

			if (!(kind in sizes)) {
				continue;
			}

			const at = toMap(x, z);

			grown[low ? 'low' : 'big'].push({
				kind, x: at.x, y: (y - Sink) * IslandRise, z: at.z, scale: high / sizes[kind] * IslandScale, yaw: turn + Turn,
				stretch: 0.95 + 0.1 * random(2), hue: (random(3) - 0.5) * 0.5, bright: (0.9 + 0.2 * random(4)) * light, sx: 0, sz: 0
			});
		}
	}

	return grown;
}

type Square = [x0: number, z0: number, x1: number, z1: number];

/** Plants by where they stand */
export class PlantSquares {
	private readonly cells: Map<string, YardPlant[]> = new Map();

	public constructor(plants: YardPlant[]) {
		for (const plant of plants) {
			const key = `${Math.floor(plant.x / Cell)},${Math.floor(plant.z / Cell)}`;

			this.cells.set(key, [...this.cells.get(key) ?? [], plant]);
		}
	}

	/** In a square made of whole cells */
	public get(x0: number, z0: number, x1: number, z1: number): YardPlant[] {
		const found: YardPlant[] = [];

		if (this.cells.size > 0) {
			for (let i = Math.round(x0 / Cell); i < Math.round(x1 / Cell); i++) {
				for (let j = Math.round(z0 / Cell); j < Math.round(z1 / Cell); j++) {
					found.push(...this.cells.get(`${i},${j}`) ?? []);
				}
			}
		}

		return found;
	}
}

/** The model of an area without the plain shapes of its plants. Null where the file is not the one they were looked for in */
export function leaveOutGreens(glb: GLBGeometry, {part: number, of, gone}: Gone): GLBGeometry | null {
	const part = glb.parts.filter(({name}) => name === LeafPart)[number];

	if (part?.count !== of * 3) {
		return null;
	}

	const kept: number[] = [];
	let from = 0;

	for (let i = 0; i <= gone.length; i += 2) {
		const to = i < gone.length ? gone[i] : of;

		for (let k = from * 3; k < to * 3; k++) {
			kept.push(glb.indices[part.start + k]);
		}

		from = to + gone[i + 1];
	}

	const indices = glb.indices.slice();

	indices.set(kept, part.start);
	return {...glb, indices, parts: glb.parts.map(one => one === part ? {...one, count: kept.length} : one).filter(({count}) => count > 0)};
}

/** The models by the picture they share: each picture is two draws, near and far */
function getGroups(): string[][] {
	const all = new Set(Object.values(Rules.kinds).flatMap(({as, tall}) => [as, tall?.as ?? {}].flatMap(kinds => Object.keys(kinds))));
	const groups: Map<string, string[]> = new Map();

	for (const kind of all) {
		const folder = kind.split('/')[0];

		groups.set(folder, [...groups.get(folder) ?? [], kind]);
	}

	return [...groups.values()];
}

export interface IslandPlants {
	/** What is drawn of the model of an area: the plants in it are left out, others stand there */
	clear(name: string, level: 'far' | 'near', glb: GLBGeometry): Promise<GLBGeometry>;
	/** With every picture, of every area: whether what it has stands there now */
	keep(name: string, area: Area, isThere: boolean): void;
	update(deltaTime: number): void;
}

export default function createIslandPlants(context: ThreeContext): IslandPlants {
	const {heights} = context;
	const phone = isPhone();
	/** Of each area that is there; null while its files are on their way */
	const places: Map<string, Record<string, number[][]>> = new Map();
	const waiting: Map<string, number> = new Map();
	const sizes: Record<string, number> = {};
	const groves: AroundForest[] = [];
	let squares = {big: new PlantSquares([]), low: new PlantSquares([])};
	let version = 0;
	let clock = 0;
	let hasBegun = false;
	let trails: Promise<Record<string, Trail>> = null;

	const loadTrails = (): Promise<Record<string, Trail>> => trails ??= fetchReserved('plants', 'trails.json')
		.then(file => JSON.parse(new TextDecoder().decode(file)))
		.catch(e => {
			trails = null;
			throw e;
		});
	const plantAgain = (): void => {
		const grown = [...places.values()].filter(own => own).map(own => growPlants(own, sizes, Rules, phone));

		squares = {big: new PlantSquares(grown.flatMap(({big}) => big)), low: new PlantSquares(grown.flatMap(({low}) => low))};
		version++;
	};
	const rise = (x: number, z: number, dx: number, dz: number): number =>
		Math.max(-1, Math.min(1, (heights.getHeightAt(x + dx, z + dz) - heights.getHeightAt(x - dx, z - dz)) / (2 * Step)));

	const addGrove = async (kinds: string[]): Promise<void> => {
		const assets = await loadPlantAssets(name => name, kinds);
		const grove = ForestParts.createForestAround(THREE, TSL, {
			assets,
			// each grove leaves out what it has no model for
			rules: {
				big: (...square: Square) => squares.big.get(...square),
				// its lower leaves would hang in the air on one side
				under: (...square: Square) => squares.low.get(...square).map(plant => ({...plant, sx: rise(plant.x, plant.z, Step, 0), sz: rise(plant.x, plant.z, 0, Step)}))
			},
			height: (x, z) => heights.getHeightAt(x, z),
			sun: context.sun,
			lean: true,
			sink: 0,
			farShadow: false,
			// The alpha of the picture is the share of the sky's light (#281)
			coverage: false,
			buildMs: 1.5,
			chunk: Chunk,
			underChunk: Cell,
			origin: [context.pivot.x, context.pivot.y],
			levels: phone ? Rules.phoneLevels : Rules.levels,
			underLevels: phone ? Rules.phoneLowLevels : Rules.lowLevels,
			most: Most,
			ready: (x0, z0, x1, z1) => `${version}:${heights.isKnown((x0 + x1) / 2, (z0 + z1) / 2) ? heights.cutVersion : ''}`
		});

		// as the yards of bank.ts
		grove.uniforms.glow.value = 0.45;
		limitShadows(grove, WidestShadow);

		// The shaders are made on the side
		for (const mesh of [grove.near, grove.far]) {
			mesh.visible = true;
			mesh.geometry.instanceCount = 1;
		}

		// the small screen shows little of them, and each is a second drawing of all leaves
		grove.near.castShadow = !phone;
		await context.warmup.prepare(grove.object);
		Object.assign(sizes, getSizes(assets.plants));
		context.scene.add(grove.object);
		groves.push(grove);
		plantAgain();
	};
	const tryToAdd = (kinds: string[]): void => {
		addGrove(kinds).catch(error => {
			console.warn('Nothing grows on the island, trying again', error);
			setTimeout(() => tryToAdd(kinds), RetryAfter * 1000);
		});
	};

	return {
		async clear(name, level, glb): Promise<GLBGeometry> {
			const trail = (await loadTrails())[name];
			const cleared = trail?.[level] ? leaveOutGreens(glb, trail[level]) : glb;

			if (!cleared) {
				console.error(`${name}_${level}.glb is not the file its plants were looked for in: run tools/scenery/greens.py`);
			}

			return cleared ?? glb;
		},
		keep(name, area, isThere): void {
			if (!isThere) {
				if (places.get(name)) {
					places.delete(name);
					plantAgain();
				}

				return;
			}

			if (places.has(name) || clock < (waiting.get(name) ?? 0)) {
				return;
			}

			places.set(name, null);
			(async (): Promise<void> => {
				const wood = area.wood ? readWood(area, await fetchReserved('town', area.wood.file)) : {};
				const all = [area.props, wood, (await loadTrails())[name]?.props ?? {}];
				const own = Object.keys(Rules.kinds).filter(slot => all.some(one => one[slot]?.length));

				places.set(name, Object.fromEntries(own.map(slot => [slot, all.flatMap(one => one[slot] ?? [])])));

				if (own.length > 0 && !hasBegun) {
					hasBegun = true;
					getGroups().forEach(tryToAdd);
				}

				plantAgain();
			})().catch(e => {
				console.error('Could not load the trees of the town', e);
				places.delete(name);
				waiting.set(name, clock + RetryAfter);
			});
		},
		update(deltaTime): void {
			clock += deltaTime;

			const {body} = context.systemManager.getSystem(ControlsSystem);

			for (const grove of groves) {
				grove.object.visible = context.mapShare < 1;

				if (grove.object.visible) {
					// Behind the person the camera stands in the leaves: those between the two are left out
					grove.uniforms.clear.value = getLeafClear(body?.cameraDistance);
					grove.setOrigin(context.pivot.x, context.pivot.y);
					grove.update(deltaTime, context.camera);
				}
			}
		}
	};
}
