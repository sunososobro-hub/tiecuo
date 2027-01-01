import {afterAll, describe, expect, it, jest} from "@jest/globals";
import * as fs from "fs";
import * as path from "path";
import openBuilding, {DoorHeight, DoorWidth, FrameWidth, OpenedBuilding} from "./openBuilding";
import getMapmoor from "~/lib/mapmoor";
import ModelLibrary from "~/app/world/ModelLibrary";
import HouseModels, {HouseBuilder} from "~/app/objects/models/HouseModels";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import loadShutterModel from "~/app/objects/models/shutterModel";
import * as houseParts from "~/resources/houseParts.json";
import {ArcadeDepth, HouseRecipes, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";
import {BuildingNumbers, Colors, HouseSize, SignShape} from "~/lib/tile-processing/tile3d/taiwan/buildingValues";

// The one rule for the openings of every house (#1203; the rule itself is mapmoor's, see its AGENTS.md): a door, a roll-up
// shutter and a window never share a place, a shutter has no door in it, a home has one shutter at most, a door stands on
// the ground. Every kind of townhouse in HouseRecipes and houses of the map of many widths, ways and slopes are held to
// it here, so a new kind is in without being listed

// webpack gives JSON a default export, the tests' compiler does not. The parts are read from their bundled copies here
jest.mock('~/resources/houseParts.json', () => ({default: jest.requireActual('~/resources/houseParts.json')}));
jest.mock('~/app/world/ModelLibrary', () => ({default: {loadHousePart: jest.fn(), loadModel: jest.fn()}}));

type Opening = {kind: 'door' | 'shutter' | 'window'; from: number; to: number; bottom: number; top: number};

/** Every part a house is put together from is either a kind of opening or none: a new one has to be put down here */
const NoOpening = [
	'arcade', 'room', 'room_open', 'shell', 'shell_plain', 'front_wide', 'front_two', 'front_balcony', 'ac_split', 'ac_window',
	'roof_flat', 'stair_house', 'roof_tin', 'tin_room', 'water_tank', 'water_tank_flat', 'skirting', 'stairs', 'stair_rail',
	'floor_rail', 'rail_post'
];
const getKind = (part: string): Opening['kind'] | null => (
	/^(window|grille)_/.test(part) ? 'window' : /^door_/.test(part) ? 'door' : /^shutter/.test(part) ? 'shutter' : null
);

const Parts = ((houseParts as any).default ?? houseParts) as Record<string, {local: string; sockets: Record<string, number[][]>}>;
const readPart = (name: string): GLBGeometry => {
	const file = fs.readFileSync(path.join(__dirname, '../../../resources', Parts[name].local));

	return parseGLB(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
};

interface Placed {
	kind: Opening['kind'];
	/** Which way it faces, degrees, and how deep in the house it stands */
	turn: number;
	depth: number;
	spot: string;
	from: number;
	to: number;
	bottom: number;
	top: number;
}

function place(part: string, geometry: GLBGeometry, [x, y, z, turn = 0]: number[]): Placed {
	const isAcross = Math.abs(turn % 180) === 90;
	const angle = turn * Math.PI / 180;
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const along: number[] = [];
	const height: number[] = [];

	for (let i = 0; i < geometry.position.length; i += 3) {
		const [px, py, pz] = geometry.position.subarray(i, i + 3);

		along.push(isAcross ? z - px * sin + pz * cos : x + px * cos + pz * sin);
		height.push(y + py);
	}

	return {
		kind: getKind(part), turn, depth: isAcross ? x : z, spot: [x, y, z, turn].join(),
		from: Math.min(...along), to: Math.max(...along), bottom: Math.min(...height), top: Math.max(...height)
	};
}

/** A cage belongs to the window behind it, and the curtain to its frame: together they are one opening */
function join(placed: Placed[]): Placed[] {
	const joined: Map<string, Placed> = new Map();

	for (const part of placed) {
		const key = `${part.kind} ${part.spot}`;
		const other = joined.get(key);

		joined.set(key, other ? {
			...other, from: Math.min(other.from, part.from), to: Math.max(other.to, part.to),
			bottom: Math.min(other.bottom, part.bottom), top: Math.max(other.top, part.top)
		} : part);
	}

	return [...joined.values()];
}

/** The parts of one townhouse near by, as HouseModels puts them together, and its curtain as DoorSystem hangs it */
function townhouse(recipe: number, room: string, curtain: Placed): Placed[] {
	const geometries = new Map(Object.keys(Parts).map(name => [name, readPart(name)]));
	const names = new Map([...geometries].map(([name, geometry]) => [geometry, name]));
	const placed: Placed[] = [curtain];
	const spy = jest.spyOn(HouseBuilder.prototype, 'addPart').mockImplementation((geometry, pose) => {
		const name = names.get(geometry);

		if (getKind(name)) {
			placed.push(place(name, geometry, pose));
		}
	});

	(HouseModels as any).buildNear(HouseRecipes[recipe], recipe, geometries, room, new Map());
	spy.mockRestore();

	return join(placed);
}

/** What the shutter system hangs in the front of a townhouse, and the models it took for that */
async function hangCurtain(): Promise<{curtain: GLBGeometry; taken: string[]}> {
	const taken: string[] = [];
	const part = jest.spyOn(ModelLibrary, 'loadHousePart').mockImplementation(async name => {
		taken.push(name);

		return readPart(name);
	});
	const model = jest.spyOn(ModelLibrary, 'loadModel').mockImplementation(async name => {
		taken.push(name);

		return readPart('shutter_curtain') as any;
	});
	const curtain = await loadShutterModel() as unknown as GLBGeometry;

	part.mockRestore();
	model.mockRestore();

	return {curtain, taken};
}

/** Is this point of the front behind the curtain, seen from the street? */
function isCovered({position, indices}: {position: Float32Array; indices: Uint16Array | Uint32Array}, x: number, y: number): boolean {
	for (let i = 0; i < indices.length; i += 3) {
		const [[ax, ay], [bx, by], [cx, cy]] = [0, 1, 2].map(k => [position[indices[i + k] * 3], position[indices[i + k] * 3 + 1]]);
		const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);

		if (Math.abs(d) < 1e-9) {
			continue;
		}

		const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d;
		const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;

		if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) {
			return true;
		}
	}

	return false;
}

/** One wall each: parts facing the same way at about the same depth */
function faultsBetween(placed: Placed[]): string[] {
	return placed.flatMap((a, i) => placed.slice(i + 1)
		.filter(b => a.turn === b.turn && Math.abs(a.depth - b.depth) < 0.6)
		.flatMap(b => getMapmoor().findOpeningFaults([a, b]).map(fault => `${fault} at ${a.spot}`)));
}

/** The simple models have the ground floor painted in one color where the shutter is: a second one there is a door */
function simpleFaults({position, color, indices}: {position: Float32Array; color: Float32Array; indices: Uint32Array}): string[] {
	const colors: Set<string> = new Set();

	for (let i = 0; i < indices.length; i += 3) {
		const corners = [0, 1, 2].map(k => indices[i + k]);
		const points = corners.map(v => position.subarray(v * 3, v * 3 + 3));

		// just before the wall at the back of the arcade: the shutter, and whatever would be hung on it
		if (points.every(([, , z]) => z > -ArcadeDepth + 0.01 && z < -ArcadeDepth + 0.15) &&
			Math.max(...points.map(p => p[0])) > -1.7 && Math.min(...points.map(p => p[0])) < 1.7 &&
			Math.max(...points.map(p => p[1])) > 0.4 && Math.min(...points.map(p => p[1])) < 2.6) {
			colors.add([...color.subarray(corners[0] * 3, corners[0] * 3 + 3)].map(c => c.toFixed(2)).join());
		}
	}

	return colors.size > 1 ? ['door on shutter'] : [];
}

const tally: Record<string, number> = {};

afterAll(() => {
	process.stdout.write(`openings (#1203): ${JSON.stringify(tally)}\n`);
});

describe('the townhouses made of parts', () => {
	it('are all of parts that are known to be an opening or not', () => {
		expect(Object.keys(Parts).filter(name => !getKind(name) && !NoOpening.includes(name))).toEqual([]);
	});

	it('have a whole curtain, with no door in it or beside it', async () => {
		const {curtain, taken} = await hangCurtain();
		const holes: string[] = [];

		expect(taken.filter(name => getKind(name) !== 'shutter' || /door/.test(name))).toEqual([]);

		for (let x = -1.7; x <= 1.7; x += 0.17) {
			for (let y = 0.4; y <= 2.2; y += 0.2) {
				if (!isCovered(curtain, x, y)) {
					holes.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
				}
			}
		}

		expect(holes).toEqual([]);
	});

	it('have no opening on another, near by and far off', async () => {
		(global as any).location = {search: ''};
		const {curtain} = await hangCurtain();
		const [pose] = Parts.arcade.sockets.shutter;
		const hung = place('shutter_curtain', curtain, pose);
		const faults: string[] = [];
		const simple = HouseModels.getSimpleModels();

		HouseRecipes.forEach((_, recipe) => {
			const found = [
				...['room', 'room_open'].flatMap(room => faultsBetween(townhouse(recipe, room, hung))),
				...simple.filter(({name}) => name.startsWith(`house${recipe}`) && !/\d/.test(name.slice(`house${recipe}`.length)))
					.flatMap(({model}) => simpleFaults(model as any))
			];

			faults.push(...[...new Set(found)].map(fault => `house${recipe}: ${fault}`));
		});
		tally.townhouses = HouseRecipes.length;
		tally.townhouseFaults = faults.length;

		// the shutter is most of the front: a shutter drawn narrower than its lot leaves room for nothing else
		expect(hung.to - hung.from).toBeGreaterThan(HouseWidth * 0.7);
		expect(faults).toEqual([]);
	});
});

type Ground = (x: number, z: number) => number;

interface Shape {
	kind: string;
	material: string;
	levels: number;
	width: number;
	angle: number;
	slope: number;
	floorToRoad: boolean;
}

function build({kind, material, levels, width, angle, slope, floorToRoad}: Shape, id: number): {buffers: any; size: number; ground: Ground} {
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const node = ([px, pz]: number[]): any => ({
		type: 'node', osmReference: null, descriptor: null, x: 200 + px * cos - pz * sin, y: 200 + px * sin + pz * cos, rotation: 0
	});
	const house: any = {
		type: 'area',
		osmReference: {type: 0, id},
		descriptor: {
			type: 'building', buildingKind: kind, buildingLevels: levels, buildingHeight: levels * 3.2, buildingMinHeight: 0,
			buildingRoofHeight: 0, buildingRoofType: 'flat', buildingFacadeMaterial: material, buildingFacadeColor: 0xffffff,
			buildingRoofMaterial: 'concrete', buildingRoofColor: 0x808080, buildingWindows: true, buildingFoundation: slope > 0
		},
		rings: [{type: VectorAreaRingType.Outer, nodes: [[width, 0], [0, 0], [0, -10], [width, -10], [width, 0]].map(node)}]
	};
	const road: any = {
		type: 'polyline', osmReference: {type: 1, id: 1}, descriptor: {type: 'path', pathType: 'roadway', roadClass: 'residential', width: 6},
		nodes: [[-30, 6], [width + 30, 6]].map(node)
	};
	const ground: Ground = (x, z) => (x + z - 400) * slope;
	const area = getMapmoor().createAreas({
		map: {areas: [house], polylines: [road]}, scale: 1, ground: {materialNumbers: MaterialNumbers},
		buildings: {materialNumbers: BuildingNumbers, colors: Colors, houseWidth: HouseSize.width, signShape: SignShape, floorToRoad}
	});
	const request = area.getRequestedHeightPositions();
	request.callback(new Float64Array(request.positions.length / 2)
		.map((_, i) => ground(request.positions[i * 2], request.positions[i * 2 + 1])));
	const buffers = (area.getFeatures() as any[]).find(f => f.type === 'extruded');
	const size = buffers.positionBuffer.length / 3;

	return {buffers: {...buffers, localIdBuffer: new Uint32Array(size)}, size, ground};
}

interface WallPoint {
	position: number[];
	uv: number[];
	color: number[];
	textureId: number;
}

const toRGB = (c: number): string => [c >> 16, (c >> 8) & 0xff, c & 0xff].join();
const ShutterColors: string[] = Colors.shutter.map(toRGB);
const isShutter = ({textureId, color}: WallPoint): boolean => textureId === ExtrudedTextures.RoofMetal && ShutterColors.includes(color.join());
/** Glass fronts are a wall that one sees through: a door belongs in them */
const Windows: number[] = Object.entries(ExtrudedTextures).filter(([name]) => /Window$/.test(name)).map(([, id]) => id);
const isWindow = (textureId: number): boolean => Windows.includes(textureId);

/** What stands on the wall through these two points, in meters along it from the first */
function onWall(vertices: WallPoint[], line: [number, number, number, number]): Opening[] {
	const [x0, z0, x1, z1] = line;
	const length = Math.hypot(x1 - x0, z1 - z0);
	const [dx, dz] = [(x1 - x0) / length, (z1 - z0) / length];
	const shutters: Map<string, Opening> = new Map();

	for (let i = 0; i + 3 <= vertices.length; i += 3) {
		const t = vertices.slice(i, i + 3);

		if (!isShutter(t[0]) || t.some(({position: [x, , z]}) => Math.abs((x - x0) * dz - (z - z0) * dx) > 0.08)) {
			continue;
		}

		const s = t.map(({position: [x, , z]}) => (x - x0) * dx + (z - z0) * dz);
		const y = t.map(v => v.position[1]);
		const shutter: Opening = {kind: 'shutter', from: Math.min(...s), to: Math.max(...s), bottom: Math.min(...y), top: Math.max(...y)};

		// no slivers of the side of a box
		if (shutter.to - shutter.from < 0.3 || shutter.top - shutter.bottom < 0.3) {
			continue;
		}

		// the two triangles of one panel: on a slope its foot is slanted, so each reaches down to its own depth
		const key = `${shutter.from.toFixed(1)} ${shutter.to.toFixed(1)}`;
		const other = shutters.get(key);

		if (other && shutter.bottom < other.top && other.bottom < shutter.top) {
			shutters.set(key, {...other, bottom: Math.min(other.bottom, shutter.bottom), top: Math.max(other.top, shutter.top)});
		} else {
			shutters.set(other ? `${key} ${i}` : key, shutter);
		}
	}

	const windows: Map<string, Opening> = new Map(getMapmoor().findPaintedWindows(vertices, line, isWindow)
		.map(w => [[w.from, w.to, w.bottom, w.top].map(v => v.toFixed(1)).join(), {kind: 'window' as const, ...w}]));

	return [...shutters.values(), ...windows.values()];
}

/** The walls with shutters, each by the ends of one of them */
function shutterWalls(vertices: WallPoint[]): [number, number, number, number][] {
	const walls: Map<string, [number, number, number, number]> = new Map();

	for (let i = 0; i + 3 <= vertices.length; i += 3) {
		if (!isShutter(vertices[i])) {
			continue;
		}

		const [a, ...rest] = vertices.slice(i, i + 3).map(v => v.position);
		const b = rest.sort((p, q) => Math.hypot(q[0] - a[0], q[2] - a[2]) - Math.hypot(p[0] - a[0], p[2] - a[2]))[0];
		const length = Math.hypot(b[0] - a[0], b[2] - a[2]);

		if (length < 0.3) {
			continue;
		}

		// the same line whichever way round and from wherever on it
		const sign = b[0] - a[0] > 1e-3 || Math.abs(b[0] - a[0]) <= 1e-3 && b[2] > a[2] ? 1 : -1;
		const [dx, dz] = [(b[0] - a[0]) / length * sign, (b[2] - a[2]) / length * sign];
		const back = a[0] * dx + a[2] * dz;

		walls.set([dx, dz, a[0] * dz - a[2] * dx].map(v => v.toFixed(1)).join(), [a[0] - dx * back, a[2] - dz * back, a[0] - dx * back + dx, a[2] - dz * back + dz]);
	}

	return [...walls.values()];
}

/** On one wall, without the windows among themselves: those are one picture */
const faultsOn = (openings: Opening[]): string[] => openings.flatMap((a, i) => openings.slice(i + 1)
	.filter(b => a.kind !== 'window' || b.kind !== 'window')
	.flatMap(b => getMapmoor().findOpeningFaults([a, b])));

const readPoints = ({positionBuffer, uvBuffer, colorBuffer, textureIdBuffer}: any): WallPoint[] => (
	[...textureIdBuffer].map((textureId: number, i) => ({
		textureId, position: [...positionBuffer.slice(i * 3, i * 3 + 3)] as number[], uv: [...uvBuffer.slice(i * 2, i * 2 + 2)] as number[],
		color: [...colorBuffer.slice(i * 3, i * 3 + 3)] as number[]
	}))
);

/** The door cut into a house against what else is on that wall, and its foot */
function doorFaults(opened: OpenedBuilding, ground: Ground): string[] {
	const {door, floorHeight, vertices} = opened;
	const [tx, tz] = [-door.inZ, door.inX];
	// far enough back that the whole wall is ahead
	const line: [number, number, number, number] = [door.x - tx * 100, door.z - tz * 100, door.x + tx * 100, door.z + tz * 100];
	const frame = DoorWidth / 2 + FrameWidth;
	const cut: Opening = {
		kind: 'door', from: 100 - frame, to: 100 + frame, bottom: floorHeight,
		top: Math.min(floorHeight + DoorHeight, Math.max(...vertices.map(v => v.position[1]))) - 0.15
	};
	const faults = onWall(vertices, line).flatMap(other => getMapmoor().findOpeningFaults([cut, other]));
	const street = ground(door.x, door.z);

	// higher than a step: steps lead down to the street
	if (floorHeight - street > 0.25) {
		const steps = vertices.filter(v => v.textureId === ExtrudedTextures.RoofConcrete && v.normal[1] === 1 &&
			v.color.join() === toRGB(Colors.shutterWall));

		if (!(Math.min(...steps.map(v => v.position[1])) - street <= 0.25)) {
			faults.push('door off the ground');
		}
	}

	return faults;
}

const Widths = [3, 3.6, 4.5, 6, 9, 13, 22];
const Angles = [0, 0.4, Math.PI / 2, 2.2, Math.PI, 4.3];
const Slopes = [0, 0.03, 0.08, 0.2];
const Kinds = ['house', 'yes', 'apartments', 'commercial', 'retail', 'school', 'temple'];
const Materials = ['plaster', 'brick', 'wood', 'cementBlock', 'glass'];
const Levels = [1, 2, 3, 5];

describe('the houses of the map', () => {
	it('have no door, shutter or window on another, as drawn and with a door cut into them', () => {
		const faults: string[] = [];
		let houses = 0;
		let doors = 0;
		let shopFronts = 0;
		let windows = 0;

		// every width on every slope, the rest in turn
		Widths.forEach((width, i) => Slopes.forEach((slope, j) => Angles.forEach((angle, k) => {
			const n = (i * Slopes.length + j) * Angles.length + k;
			const shape: Shape = {
				width, angle, slope, floorToRoad: (n >> 1) % 2 === 1,
				kind: Kinds[n % Kinds.length], material: Materials[n % Materials.length], levels: Levels[(n >> 2) % Levels.length]
			};
			const {buffers, size, ground} = build(shape, 1000 + n * 7);
			const drawn = readPoints(buffers);
			const opened = openBuilding(buffers, 0, size, ground);
			const found: string[] = [];

			houses++;

			for (const vertices of opened ? [drawn, opened.vertices] : [drawn]) {
				const walls = shutterWalls(vertices);

				for (const wall of walls) {
					const openings = onWall(vertices, wall);
					const shutters = openings.filter(o => o.kind === 'shutter').length;

					windows += openings.filter(o => o.kind === 'window').length;
					found.push(...faultsOn(openings));

					// one home for each lot that fits along the front
					if (shutters > Math.max(1, Math.round(width / HouseSize.width))) {
						found.push(`${shutters} shutters in one home`);
					}
				}

				shopFronts += walls.length ? 1 : 0;
			}

			if (opened) {
				doors++;
				found.push(...doorFaults(opened, ground));
			}

			faults.push(...[...new Set(found)].map(fault => `${fault}: ${JSON.stringify(shape)}`));
		})));

		Object.assign(tally, {mapHouses: houses, mapDoors: doors, mapShopFronts: shopFronts, mapWindowsBesideShutters: windows, mapFaults: faults.length});
		expect(doors).toBeGreaterThan(houses / 2);
		expect(shopFronts).toBeGreaterThan(houses / 4);
		// else the scan saw no windows to hold the shutters against
		expect(windows).toBeGreaterThan(houses / 4);
		expect(faults).toEqual([]);
	}, 600000);
});
