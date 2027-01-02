jest.mock("~/app/world/ResourceLoader", () => ({__esModule: true, default: {}}));
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const folder = y === 28054 ? __dirname : `${__dirname}/../../../../lib/tile-processing/tile3d/roadScan`;
		const data = (jest.requireActual("fs") as typeof import("fs")).readFileSync(`${folder}/${x}_${y}.pbf`);
		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length) as ArrayBuffer;
	}
}));

import {beforeAll, describe, expect, it, jest} from "@jest/globals";
import loadPlace, {Place} from "~/app/world/infection/wallWalk/loadPlace";
import WalkCollision, {CollisionTile} from "~/app/controls/WalkCollision";
import Tile from "~/app/objects/Tile";
import TileBuilding from "~/app/world/TileBuilding";
import isMiddleIn from "~/app/world/isMiddleIn";
import {finish} from "~/lib/steps";
import type {OpenedBuilding} from "../openBuilding";

// Buildings near the edge are in both of these tiles of Taipei, and have the same rooms whichever comes first (#1447).
// © OpenStreetMap contributors (ODbL), buildings also from Overture (CC BY 4.0)

/** The one of 16 storeys that the ticket is about. All of it is 22 meters and more from the edge, and still in both */
const Tower = 257637118;
/** Ways of the map that came out with other rooms or another door in the one than in the other: a tower of 15 storeys and houses */
const Visited = [Tower, 668836501, 588108937, 1241584604, 1241584618, 1241584632];

interface Loaded extends CollisionTile {
	opened: Map<number, OpenedBuilding>;
	hideBuilding: (id: number) => void;
	showBuilding: (id: number) => void;
}

/** A tile as `Tile` keeps it: buildings go by the numbers of the map, and each is seen, left to another tile, or hollow */
function createTile(place: Place): Loaded {
	const {tile} = place.create();
	const {idBuffer} = tile.extrudedMesh.data;
	const hidden = new Set<number>();
	const opened: Loaded['opened'] = new Map();

	return {
		...tile, opened,
		buildingOffsetMap: new Map(Array.from(tile.buildingOffsetMap, ([i, range]) => [Tile.getPackedId(idBuffer[i * 2], idBuffer[i * 2 + 1]), range])),
		isBuildingVisible: id => !hidden.has(id),
		hideBuilding: id => hidden.add(id),
		showBuilding: id => hidden.delete(id),
		addInterior: (id, interior): void => {
			expect(opened.has(id)).toBe(false);
			hidden.add(id);
			opened.set(id, interior);
			tile.interiors.push(interior);
		}
	};
}

class World {
	public readonly tiles: Loaded[] = [];
	public readonly collision = new WalkCollision(() => this.tiles, this.places[0].size, true, true);
	private readonly buildings: Map<number, TileBuilding> = new Map();

	public constructor(private readonly places: Place[]) {
	}

	/** As `TileObjectsSystem` does when a tile is there */
	public add(place: Place): Loaded {
		const tile = createTile(place);

		this.tiles.push(tile);

		for (const id of tile.buildingOffsetMap.keys()) {
			if (!this.buildings.has(id)) {
				this.buildings.set(id, new TileBuilding(id));
			}

			this.buildings.get(id).addParent(tile as unknown as Tile);
		}

		return tile;
	}

	public remove(tile: Loaded): void {
		this.tiles.splice(this.tiles.indexOf(tile), 1);

		for (const id of tile.buildingOffsetMap.keys()) {
			this.buildings.get(id).removeParent(tile as unknown as Tile);
		}
	}

	/** Somebody comes along, and waits until every house there is open */
	public visit(tile: Loaded, id: number): void {
		const [x, z] = getMiddle(tile, id);

		this.collision.openNear(x + tile.position.x, z + tile.position.z, () => 0);
	}

	/** The building without the solid self of it, and everything in it, in the coordinates of the world */
	public look(id: number): unknown {
		const [tile, ...others] = this.tiles.filter(({opened}) => opened.has(id));

		if (!tile) {
			return null;
		}

		expect(others).toEqual([]);
		// nobody runs into the walls of the next tile's
		expect(this.tiles.filter(o => o.buildingOffsetMap.has(id) && o.isBuildingVisible(id))).toEqual([]);

		const {house, door, furniture, walls} = tile.opened.get(id);
		const at = tile.position;

		if (house?.planFloor) {
			finish(house.planFloor(1));
		}

		return JSON.parse(JSON.stringify({at, door, furniture, walls, storeys: house?.storeys, flights: house?.flights}));
	}
}

function getMiddle({buildingOffsetMap, extrudedMesh: {positions}}: Loaded, id: number): number[] {
	const [start, size] = buildingOffsetMap.get(id);

	return [0, 2].map(axis => {
		const places = Array.from({length: size}, (_, i) => positions[(start + i) * 3 + axis]);

		return (Math.min(...places) + Math.max(...places)) / 2;
	});
}

describe('a building in two tiles', () => {
	let places: Place[] = [];
	let inBoth: number[] = [];

	beforeAll(async () => {
		(<const>['log', 'warn', 'error', 'info']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
		places = [await loadPlace('54894_28054'), await loadPlace('54894_28055')];

		const [north, south] = places.map(createTile);

		inBoth = Array.from(north.buildingOffsetMap.keys()).filter(id => south.buildingOffsetMap.has(id));
	}, 60000);

	it('is drawn by the same one, whichever comes first', () => {
		const holders = [places, [...places].reverse()].map(order => {
			const world = new World(places);
			const tiles = order.map(place => world.add(place));

			return new Map(tiles.flatMap(tile => Array.from(tile.buildingOffsetMap.keys())
				// the middle of a few lies in a third tile
				.filter(id => inBoth.includes(id) && tile.isBuildingVisible(id) && tiles.some(o => isMiddleIn(o, id)))
				.map((id): [number, number] => [id, tile.position.x])));
		});

		expect(holders[0].size).toBeGreaterThan(30);
		expect(new Map(Array.from(holders[1]).sort())).toEqual(new Map(Array.from(holders[0]).sort()));
	});

	it('has the same rooms and furniture, whichever comes first', () => {
		const [one, other] = [places, [...places].reverse()].map(order => {
			const world = new World(places);
			const [first] = order.map(place => world.add(place));

			Visited.forEach(id => world.visit(first, id));

			return new Map(inBoth.map(id => [id, world.look(id)]));
		});
		const homes = inBoth.filter(id => one.get(id));
		const storeys = homes.map(id => (one.get(id) as {storeys?: unknown[]}).storeys?.length ?? 1);

		expect(homes).toEqual(expect.arrayContaining(Visited));
		// high blocks and houses, both
		expect(storeys.filter(n => n > 4).length).toBeGreaterThan(1);
		expect(storeys.filter(n => n > 1 && n <= 4).length).toBeGreaterThan(1);

		for (const id of inBoth) {
			expect(other.get(id)).toEqual(one.get(id));
		}
	}, 120000);

	it('waits for the tile with its middle, and is opened once', () => {
		const world = new World(places);
		const isInNorth = isMiddleIn(createTile(places[0]), Tower);
		const [home, next] = isInNorth ? places : [...places].reverse();
		const first = world.add(next);

		world.visit(first, Tower);
		expect(first.opened.has(Tower)).toBe(false);

		const second = world.add(home);

		world.visit(first, Tower);
		expect(second.opened.has(Tower)).toBe(true);
		expect(world.look(Tower)).not.toBeNull();

		// and is there again, if only solid, once that one is gone
		world.remove(second);
		expect(first.isBuildingVisible(Tower)).toBe(true);
	}, 60000);
});
