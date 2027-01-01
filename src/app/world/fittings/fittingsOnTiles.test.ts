// What hangs on the blocks of whole real tiles (#1330): nothing floats, sticks in the next house, or covers a shutter, a door, a sign or
// another thing on the wall. Tiles: © OpenStreetMap contributors (ODbL), buildings also from Overture (CC BY 4.0)
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const data = jest.requireActual("fs").readFileSync(`src/lib/tile-processing/tile3d/roadScan/${x}_${y}.pbf`);
		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import * as fs from "fs";
import {getGameParams} from "~/app/world/worker/gameHooks";
import isInDoorway from "~/app/world/fittings/isInDoorway";
import openBuilding, {DoorHeight, DoorWidth} from "~/app/world/interiors/openBuilding";
import {Tile3DFeaturesToBuffersConverter} from "~/lib/tile-processing/tile3d/buffers/Tile3DFeaturesToBuffersConverter";
import {FittingKind, FittingKinds, FittingNumbers, isOnRoof, isWindowPicture, RoomSizes, TileFittings, WindowSizes} from "~/lib/tile-processing/tile3d/fittings";
import type Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {Colors, SignShape} from "~/lib/tile-processing/tile3d/taiwan/buildingValues";
import {getTile3DBuffersTransferables} from "~/lib/tile-processing/tile3d/utils";
import MathUtils from "~/lib/math/MathUtils";

const {fittings: {on, ...rules}} = JSON.parse(fs.readFileSync('src/resources/config.json', 'utf8'));
// The corners are asked for where they are, in the tile
const Lands: Record<string, (x: number, z: number) => number> = {flat: () => 0, slope: (x, z) => 20 + x * 0.05 + 3 * Math.sin(z / 60)};
const make = (x: number, y: number, land: string, hasEarthworks: boolean = false): Promise<Tile3DFeatureCollection> => new Tile3DFromVectorProvider({
	...getGameParams(false),
	hasEarthworks,
	overpassEndpoint: '',
	fittings: {...rules, where: null},
	heightPromise: async (p): Promise<Float64Array> => Float64Array.from({length: p.length / 2}, (_, i) => Lands[land](p[i * 2], p[i * 2 + 1]))
}).getCollection({x, y, zoom: 16});
const made = new Map<string, Promise<Tile3DFeatureCollection>>();
/** A tile takes seconds: once for all that only read it */
const ask = (x: number, y: number, land: string): Promise<Tile3DFeatureCollection> => {
	const key = `${x} ${y} ${land}`;

	made.set(key, made.get(key) ?? make(x, y, land));

	return made.get(key);
};

// Roofs that need the straight skeleton are left out here; the builder says so for each one
beforeAll(() => {
	(<const>['log', 'warn', 'error']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
});

interface Hung {
	kind: FittingKind;
	x: number;
	y: number;
	z: number;
	rotation: number;
	wider: number;
	higher: number;
	building: string;
}

/** Across to both sides, down, up and out of the wall, meters: from the boxes of the models */
const Boxes: Record<FittingKind, [half: number, down: number, up: number, out: number]> = {
	windowWide: [1.2, 0, 1.4, 0.13], windowHalf: [0.6, 0, 1.4, 0.13], windowBath: [0.35, 0, 0.6, 0.13],
	windowWideCaged: [1.38, 0.14, 1.92, 0.76], windowHalfCaged: [0.78, 0.14, 1.92, 0.76],
	coolerSplit: [0.52, 0.36, 0.56, 0.5], coolerBox: [0.41, 0.34, 0.68, 0.57], tank: [0.6, 0, 2.5, 0.6], tankFlat: [1.05, 0, 1.55, 0.5],
	stairHouse: [RoomSizes.stairHouse.width / 2, 0, 2.64, RoomSizes.stairHouse.depth / 2], tinRoom: [RoomSizes.tinRoom.width / 2, 0, 2.85, RoomSizes.tinRoom.depth / 2]
};

const unpack = ({places, buildings}: TileFittings): Hung[] => Array.from({length: places.length / FittingNumbers}, (_, i) => {
	const [kind, x, y, z, rotation, wider, higher] = places.subarray(i * FittingNumbers, (i + 1) * FittingNumbers);

	return {kind: FittingKinds[kind], x, y, z, rotation, wider, higher, building: `${buildings[i * 2]},${buildings[i * 2 + 1]}`};
});

/** With `slack` also on a seam between two triangles */
const isInside = (x: number, z: number, t: number[][], slack: number = -1e-3): boolean => {
	const sides = t.map(([ax, , az], i) => {
		const [bx, , bz] = t[(i + 1) % 3];

		return (bx - ax) * (z - az) - (bz - az) * (x - ax);
	});

	return sides.every(side => side > -slack) || sides.every(side => side < slack);
};

const Tiles = [['54882_28049', 'flat'], ['54882_28049', 'slope'], ['54821_28082', 'slope']];

it.each(Tiles)('hangs where it should: %s %s', async (tile, land) => {
	const [x, y] = tile.split('_').map(Number);
	const scale = MathUtils.getMercatorScaleFactorForTile(x, y, 16);
	const {extruded, instances, getFittings} = await ask(x, y, land);
	const fittings = await getFittings();
	const all = unpack(fittings);
	const isShutter = (r: number, g: number, b: number): boolean => Colors.shutter.some(color => color === (r << 16 | g << 8 | b));
	const triangles = extruded.flatMap(({positionBuffer: p, colorBuffer: c, textureIdBuffer, idBuffer}) => (
		Array.from({length: p.length / 9}, (_, i) => {
			const corners = [0, 1, 2].map(k => [...p.subarray(i * 9 + k * 3, i * 9 + k * 3 + 3)]);
			const [a, b, d] = corners;
			const isLid = Math.abs((b[0] - a[0]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[0] - a[0])) > 0.01;

			return {
				corners, isLid, top: Math.max(a[1], b[1], d[1]), building: `${idBuffer[0]},${idBuffer[1]}`,
				isWindow: isWindowPicture(textureIdBuffer[i * 3]), isShutter: isShutter(c[i * 9], c[i * 9 + 1], c[i * 9 + 2])
			};
		})
	));
	const square = (px: number, pz: number): string => `${Math.floor(px / 20)},${Math.floor(pz / 20)}`;
	const near = new Map<string, typeof triangles>();

	for (const triangle of triangles) {
		const [xs, zs] = [0, 2].map(k => triangle.corners.map(corner => corner[k]));

		for (let i = Math.floor((Math.min(...xs) - 2) / 20); i <= Math.floor((Math.max(...xs) + 2) / 20); i++) {
			for (let k = Math.floor((Math.min(...zs) - 2) / 20); k <= Math.floor((Math.max(...zs) + 2) / 20); k++) {
				near.set(`${i},${k}`, near.get(`${i},${k}`) ?? []);
				near.get(`${i},${k}`).push(triangle);
			}
		}
	}

	const faults: string[] = [];
	const signs = instances.filter(({instanceType}) => instanceType.startsWith('shopSign'));
	const placed = new Map<string, Hung[]>();

	expect(all.length).toBeGreaterThan(1000);
	expect(new Set(all.map(({kind}) => kind)).size).toBeGreaterThan(8);

	for (const thing of all) {
		const [half, down, up, out] = Boxes[thing.kind].map(v => v * scale);
		const around = near.get(square(thing.x, thing.z)) ?? [];
		const say = (what: string): number => faults.push(`${thing.kind} at ${Math.round(thing.x)},${Math.round(thing.z)} ${what}`);

		if (isOnRoof(thing.kind)) {
			const [c, s] = [Math.cos(thing.rotation), Math.sin(thing.rotation)];

			for (const [p, q] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
				const [px, pz] = [thing.x + c * half * p + s * out * q, thing.z - s * half * p + c * out * q];

				if (!around.some(t => t.isLid && Math.abs(t.top - thing.y) < 0.1 && isInside(px, pz, t.corners, 0.1))) {
					say('is not on a roof');
				}

				if (around.some(t => t.isLid && Math.min(...t.corners.map(corner => corner[1])) > thing.y + 0.1 && isInside(px, pz, t.corners))) {
					say('is in a building');
				}
			}

			for (const other of (placed.get(thing.building) ?? []).filter(({kind}) => isOnRoof(kind))) {
				const [dx, dz] = [other.x - thing.x, other.z - thing.z];
				const isTurned = Math.abs(Math.cos(other.rotation - thing.rotation)) < 0.5;
				const [wide, deep] = [Boxes[other.kind][isTurned ? 3 : 0], Boxes[other.kind][isTurned ? 0 : 3]].map(v => v * scale);

				if (Math.abs(c * dx - s * dz) < half + wide && Math.abs(s * dx + c * dz) < out + deep) {
					say(`is in a ${other.kind}`);
				}
			}

			placed.set(thing.building, [...placed.get(thing.building) ?? [], thing]);

			continue;
		}

		const [nx, nz] = [Math.sin(thing.rotation), Math.cos(thing.rotation)];
		const box = {left: -half * thing.wider, right: half * thing.wider, bottom: thing.y - down * thing.higher, top: thing.y + up * thing.higher};
		/** Along the wall to the right, and out of it */
		const onWall = ([px, , pz]: number[]): [number, number] => [(px - thing.x) * nz - (pz - thing.z) * nx, (px - thing.x) * nx + (pz - thing.z) * nz];
		const isOn = (t: typeof triangles[number]): boolean => t.corners.every(corner => Math.abs(onWall(corner)[1]) < 0.15);
		const covers = (t: typeof triangles[number]): boolean => {
			const [along, heights] = [t.corners.map(corner => onWall(corner)[0]), t.corners.map(corner => corner[1])];

			return Math.min(...along) < box.right - 0.05 && Math.max(...along) > box.left + 0.05 &&
				Math.min(...heights) < box.top - 0.05 && Math.max(...heights) > box.bottom + 0.05;
		};

		if (!around.some(t => t.building === thing.building && isOn(t) && covers(t))) {
			say('hangs on nothing');
		}

		if (around.some(t => t.isShutter && isOn(t) && covers(t))) {
			say('covers a shutter');
		}

		for (const side of [box.left, 0, box.right]) {
			const [px, pz] = [thing.x + nz * side + nx * out, thing.z - nx * side + nz * out];

			if (around.some(t => t.isLid && t.building !== thing.building && t.top > thing.y && isInside(px, pz, t.corners))) {
				say('sticks in the next house');
				break;
			}
		}

		if (!thing.kind.startsWith('windowB') && signs.some(sign => {
			const [along, off] = onWall([sign.x, 0, sign.z]);
			const [bottom, top] = [SignShape.boardBottom, SignShape.boardTop].map(v => sign.y + v * sign.scale);

			return Math.abs(off) < 0.8 * scale && Math.abs(along) < 2 * sign.scale + box.right && bottom < box.top && top > box.bottom &&
				Math.abs(along) < 2 * sign.scale && !/Caged$/.test(thing.kind);
		})) {
			say('covers a sign');
		}

		if (thing.y - down - Lands[land](thing.x, thing.z) * scale < 0.1) {
			say('is in the ground');
		}

		// Against what hangs on the same wall already
		for (const other of (placed.get(thing.building) ?? []).filter(({kind}) => !isOnRoof(kind))) {
			const [along, off] = onWall([other.x, 0, other.z]);
			const [otherHalf, otherDown, otherUp] = Boxes[other.kind].map(v => v * scale);

			if (Math.cos(other.rotation - thing.rotation) > 0.99 && Math.abs(off) < 0.2 &&
				along - otherHalf * other.wider < box.right - 0.05 && along + otherHalf * other.wider > box.left + 0.05 &&
				other.y - otherDown * other.higher < box.top - 0.05 && other.y + otherUp * other.higher > box.bottom + 0.05) {
				say(`is on a ${other.kind}`);
			}
		}

		placed.set(thing.building, [...placed.get(thing.building) ?? [], thing]);
	}

	expect([faults.length, faults.slice(0, 12)]).toEqual([0, []]);
}, 120000);

it('is the same every time', async () => {
	const [first, second] = [await ask(54821, 28082, 'slope'), await make(54821, 28082, 'slope')];

	expect(await second.getFittings()).toEqual(await first.getFittings());
}, 120000);

it('can still be worked out when the tile was sent to the page, which takes its arrays away', async () => {
	const collection = await make(54821, 28082, 'slope', true);
	const buffers = Tile3DFeaturesToBuffersConverter.convert(collection);

	for (const buffer of new Set(getTile3DBuffersTransferables(buffers))) {
		(buffer as any).transfer();
	}

	expect([buffers.extruded.positionBuffer.length, buffers.earthworks.blocks.length]).toEqual([0, 0]);

	const [sent, whole] = [await collection.getFittings(), await (await make(54821, 28082, 'slope', true)).getFittings()];

	// Parts of one building are one by then: a few windows look at their own walls now
	expect(sent.places.length).toBeGreaterThan(whole.places.length * 0.97);
}, 120000);

it('leaves the door of an opened house free', async () => {
	const collection = await ask(54882, 28049, 'flat');
	const scale = MathUtils.getMercatorScaleFactorForTile(54882, 28049, 16);
	// In this order, as the worker does it: the tile is away when this is asked
	const {extruded} = Tile3DFeaturesToBuffersConverter.convert(collection);
	const fittings = await collection.getFittings();
	const all = unpack(fittings).filter(({kind}) => kind.startsWith('window'));
	let [opened, taken] = [0, 0];

	for (let i = 0; i < extruded.offsetBuffer.length; i += 9) {
		const start = extruded.offsetBuffer[i];
		const interior = openBuilding(extruded, start, (extruded.offsetBuffer[i + 1] ?? extruded.positionBuffer.length / 3) - start, () => 0);

		if (!interior) {
			continue;
		}

		const {door, floorHeight} = interior;
		const own = all.filter(({building}) => building === `${extruded.idBuffer[i * 2]},${extruded.idBuffer[i * 2 + 1]}`);

		opened++;
		taken += own.filter(window => isInDoorway(window, interior, scale)).length;

		for (const window of own.filter(one => !isInDoorway(one, interior, scale))) {
			const [dx, dz] = [window.x - door.x, window.z - door.z];
			const half = WindowSizes[window.kind.replace('Caged', '') as keyof typeof WindowSizes][0] / 2 * window.wider * scale;
			const isBeside = Math.abs(dx * door.inX + dz * door.inZ) > 0.3 || Math.abs(dx * door.inZ - dz * door.inX) > half + DoorWidth / 2;

			expect(isBeside || window.y > floorHeight + DoorHeight).toBe(true);
		}
	}

	expect(opened).toBeGreaterThan(10);
	expect(taken).toBeGreaterThan(0);
}, 120000);
