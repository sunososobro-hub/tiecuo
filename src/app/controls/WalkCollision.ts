import openBuilding, {DoorHeight, DoorWidth, isOnFloor, Obstacle, OpenedBuilding, Vertex} from "~/app/world/interiors/openBuilding";
import {
	createDoor, createDoorState, Door, DoorHandle, DoorReach, DoorState, getHandle, getShutterPlace, isDoorThere
} from "~/app/world/interiors/doors";
import {createShutterState, isRaised, ShutterBox, ShutterHalf, ShutterState} from "~/app/world/interiors/shutters";
import furnish from "~/app/world/interiors/furnish";
import {
	getPartHouseOutline, getPartHouseRoom, getPartHouseShell, getPartHouseWalls, getShutterWalls, getStandingFloor
} from "~/app/world/interiors/partHouse";
import {getPlaceId} from "~/app/world/people/Settlement";
import MathUtils from "~/lib/math/MathUtils";
import {HouseDepth, HouseRecipes, HouseWidth, getHouseHeight} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

// What the walking person bumps into: the map's own buildings (their triangles), the made-up townhouses (boxes),
// utility poles, parked scooters, tree trunks and flower pots

const CellSize = 8;
/** Lower than this above the feet is stepped over, in meters */
const StepHeight = 0.4;
/** A roof has to be this much above the ground to count as being indoors */
const MinRoofHeight = 2;
const FloorReach = 1.5;
// Footprints of the street things that are in the way, in meters: half width, half length, height. From their models
const PoleBox = [0.2, 0.2, 9.5] as const;
const ScooterBox = [0.32, 0.86, 1.05] as const;
const FlowerPotBox = [0.36, 0.36, 0.72] as const;
/** Only the trunk is in the way: the crown is walked under */
const BetelPalmBox = [0.15, 0.15, 9.8] as const;
const BananaBox = [0.2, 0.2, 1.8] as const;
const TrunkBox = [0.2, 0.2, 4] as const;
const AcaciaBox = [0.25, 0.25, 3] as const;
/** The cones can be walked over */
const Boxes: Record<string, readonly [number, number, number]> = {
	utilityPole: PoleBox, flowerPot: FlowerPotBox, betelPalm: BetelPalmBox, banana: BananaBox, acacia: AcaciaBox,
	streetLamp: [0.13, 0.13, 7], transformerBox: [0.87, 0.49, 1.45], mailboxPair: [0.62, 0.24, 1.38]
};
/** Farther than this from a building nothing stands in the way of its door, in meters */
const ObstacleReach = 4;
const SearchStep = 0.5;
const MaxSearchRadius = 80;
/** Buildings this near to the walking person get a door and a hollow ground floor */
const OpenRadius = 25;
/** At most this many in one call, so that a town block does not stall one frame */
/** How near the middle of a doorway is under its lintel */
const DoorwayDepth = 0.6;
/** What is farther away throws no shadow that matters here, in meters */
const ShadeReach = 150;
/** Under an arcade or in a room the ceiling is about this far above the point, in meters */
const CeilingAbove = 1.8;
/** Under the box of a roll-up shutter */
const ShutterHeadroom = 2.3;
/** From the small door to the far end of its shutter and an arm's length on, with room to spare */
const HandleSearch = 8;
const OpenPerCall = 4;

/** The parts of a Tile that are needed here */
export interface CollisionTile {
	position: {x: number; z: number};
	extrudedMesh?: {positions: Float32Array; data?: Parameters<typeof openBuilding>[0]};
	interiors?: OpenedBuilding[];
	buildingOffsetMap?: Map<number, [number, number]>;
	isBuildingVisible?: (id: number) => boolean;
	addInterior?: (id: number, interior: OpenedBuilding) => void;
	closeInteriors?: () => void;
	/** What is left of buildings with a shop in them, and the shops (#243) */
	cutBuildings?: Map<number, Vertex[]>;
	shopTriangles?: Float32Array[];
	shopFloors?: {floor: number[][][]; floorHeight: number}[];
	instanceBuffers: Map<string, {rawLOD0: Float32Array}>;
}

interface Wall {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	bottom: number;
	top: number;
	/** For doors and shutters, which are not always in the way */
	isThere?: () => boolean;
	/** A thing that can be taken away: its place in the instance buffer of its tile */
	thing?: {buffer: Float32Array; at: number};
}

/** A triangle seen from above, with the height of each corner */
type Roof = [number, number, number, number, number, number, number, number, number];

interface Grid {
	walls: Map<number, Wall[]>;
	roofs: Map<number, Roof[]>;
}

const getKey = (i: number, j: number): number => i * 100000 + j;

function insert<T>(map: Map<number, T[]>, item: T, xs: number[], zs: number[]): void {
	for (let i = Math.floor(Math.min(...xs) / CellSize); i <= Math.floor(Math.max(...xs) / CellSize); i++) {
		for (let j = Math.floor(Math.min(...zs) / CellSize); j <= Math.floor(Math.max(...zs) / CellSize); j++) {
			const key = getKey(i, j);

			if (!map.has(key)) {
				map.set(key, []);
			}

			map.get(key).push(item);
		}
	}
}

function addTriangle(grid: Grid, p: number[]): void {
	const [ax, ay, az, bx, by, bz, cx, cy, cz] = p;
	const ux = bx - ax, uy = by - ay, uz = bz - az;
	const vx = cx - ax, vy = cy - ay, vz = cz - az;
	const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
	const length = Math.hypot(nx, ny, nz);

	if (length === 0) {
		return;
	}

	if (Math.abs(ny) / length > 0.2) {
		insert(grid.roofs, <Roof>p, [ax, bx, cx], [az, bz, cz]);
		return;
	}

	// An upright triangle is a line seen from above: its longest edge
	const edges = [[ax, az, bx, bz], [bx, bz, cx, cz], [cx, cz, ax, az]];
	const [x0, z0, x1, z1] = edges.reduce((a, b) => (
		Math.hypot(b[2] - b[0], b[3] - b[1]) > Math.hypot(a[2] - a[0], a[3] - a[1]) ? b : a
	));

	insert(grid.walls, {
		ax: x0, az: z0, bx: x1, bz: z1,
		bottom: Math.min(ay, by, cy),
		top: Math.max(ay, by, cy)
	}, [x0, x1], [z0, z1]);
}

/** What stands in the street of this tile: its middle and how far it reaches */
function getObstacles(tile: CollisionTile): Obstacle[] {
	const obstacles: Obstacle[] = [];

	for (const [name, {rawLOD0}] of tile.instanceBuffers) {
		const box = name === 'tree' ? TrunkBox : /^scooter\d+$/.test(name) ? ScooterBox : Boxes[name];
		const step = name === 'tree' ? 6 : 5;

		for (let i = 0; box && i < rawLOD0.length; i += step) {
			const scale = name === 'tree' ? 1 : rawLOD0[i + 3];

			obstacles.push({x: rawLOD0[i], z: rawLOD0[i + 2], radius: Math.hypot(box[0], box[1]) * scale});
		}
	}

	return obstacles;
}

/** The outlines of the townhouses made of parts, with their arcade */
function getPartHouseOutlines(tile: CollisionTile): number[][][] {
	const outlines: number[][][] = [];

	for (const [name, {rawLOD0}] of tile.instanceBuffers) {
		for (let i = 0; /^house\d+$/.test(name) && i < rawLOD0.length; i += 5) {
			outlines.push(getPartHouseOutline(rawLOD0[i], rawLOD0[i + 2], rawLOD0[i + 3], rawLOD0[i + 4]));
		}
	}

	return outlines;
}

function addHouse(grid: Grid, recipe: number, x: number, y: number, z: number, scale: number, rotation: number): void {
	const fx = Math.sin(rotation);
	const fz = Math.cos(rotation);
	const top = y + getHouseHeight(HouseRecipes[recipe]) * scale;
	const half = HouseWidth / 2 * scale;
	const corner = (localX: number, localZ: number): [number, number] => (
		[x + fz * localX + fx * localZ, z - fx * localX + fz * localZ]
	);
	const back = -HouseDepth * scale;

	for (const [ax, az, bx, bz] of getPartHouseWalls(x, z, scale, rotation)) {
		// Down to below the ground: a house on a slope stands on its highest corner
		insert(grid.walls, {ax, az, bx, bz, bottom: -Infinity, top}, [ax, bx], [az, bz]);
	}

	const [a, b, c, d] = [corner(-half, 0), corner(half, 0), corner(half, back), corner(-half, back)];

	for (const [p, q, r] of [[a, b, c], [a, c, d]]) {
		const roof: Roof = [p[0], top, p[1], q[0], top, q[1], r[0], top, r[1]];

		insert(grid.roofs, roof, [p[0], q[0], r[0]], [p[1], q[1], r[1]]);
	}
}

function addFurniture(grid: Grid, {furniture = [], floorHeight}: OpenedBuilding): void {
	for (const {corners, height} of furniture) {
		corners.forEach(([ax, az], i) => {
			const [bx, bz] = corners[(i + 1) % corners.length];

			insert(grid.walls, {ax, az, bx, bz, bottom: floorHeight, top: floorHeight + height}, [ax, bx], [az, bz]);
		});
	}
}

/**
 * The wall below an open doorway, where the floor is higher than the street: a step, not a wall. The floor reaches as
 * far as the wall does, so whoever crosses it is lifted onto it (floorLift.ts)
 */
function isSill(corners: number[][], {door, floorHeight}: OpenedBuilding): boolean {
	return corners.every(([x, y, z]) => (
		y < floorHeight + 0.01 &&
		Math.abs((x - door.x) * door.inX + (z - door.z) * door.inZ) < 0.1 &&
		Math.abs((x - door.x) * door.inZ - (z - door.z) * door.inX) < DoorWidth / 2 + 0.01
	));
}

/** The leaf in its doorway, and where it stands when it is open */
function addDoor(grid: Grid, door: Door): void {
	const {state, shutter, hingeX: ax, hingeZ: az, alongX, alongZ, inX, inZ, floorHeight, scale} = door;

	if (shutter && !shutter.hasDoor) {
		return;
	}

	for (const [dx, dz, whenOpen] of [[alongX, alongZ, false], [inX, inZ, true]] as [number, number, boolean][]) {
		const [bx, bz] = [ax + dx, az + dz];

		// From the feet of somebody who still stands on the lower ground outside
		insert(grid.walls, {
			ax, az, bx, bz, bottom: -Infinity, top: floorHeight + 2 * scale,
			isThere: () => state.isOpen === whenOpen && isDoorThere(door)
		}, [ax, bx], [az, bz]);
	}
}

/** Whatever goes up with it has to be walked around until there is room below it */
function addShutter(grid: Grid, shutter: ShutterState, [x, y, z, scale, rotation]: number[]): void {
	for (const [ax, az, bx, bz] of getShutterWalls(x, z, scale, rotation, shutter.hasDoor)) {
		insert(grid.walls, {
			ax, az, bx, bz, bottom: -Infinity, top: y + ShutterBox * scale, isThere: () => !isRaised(shutter)
		}, [ax, bx], [az, bz]);
	}
}

/** A thing standing at the point: four walls around its footprint */
function addBox(grid: Grid, [halfWidth, halfLength, height]: readonly [number, number, number], buffer: Float32Array, at: number): void {
	// taken away with a scale of 0, and put back with what it had: the size is the one at the time of building
	const [x, y, z, scale, rotation] = buffer.subarray(at, at + 5);

	if (scale === 0) {
		return;
	}

	const fx = Math.sin(rotation) * scale;
	const fz = Math.cos(rotation) * scale;
	const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => (
		[x + fz * halfWidth * i + fx * halfLength * j, z - fx * halfWidth * i + fz * halfLength * j]
	));

	corners.forEach(([ax, az], i) => {
		const [bx, bz] = corners[(i + 1) % corners.length];

		insert(grid.walls, {ax, az, bx, bz, bottom: -Infinity, top: y + height * scale, thing: {buffer, at}}, [ax, bx], [az, bz]);
	});
}

export default class WalkCollision {
	/** Kept per tile, in tile coordinates. Built when the person first comes near */
	private readonly grids: WeakMap<CollisionTile, Grid> = new WeakMap();

	/** Per tile, the middle of every building and how far it reaches, and whether it has been tried */
	private readonly buildings: WeakMap<CollisionTile, {id: number; x: number; z: number; reach: number; done: boolean}[]> = new WeakMap();

	/** Townhouses made of parts that have their room already, by their place in the buffers */
	private readonly rooms: WeakMap<CollisionTile, Set<string>> = new WeakMap();

	/** The front doors of every tile, in tile coordinates */
	private readonly doors: WeakMap<CollisionTile, Door[]> = new WeakMap();

	/** What was done to a door outlives its tile. By the id of the house */
	private readonly doorStates: Map<number, DoorState> = new Map();
	private readonly shutterStates: Map<number, ShutterState> = new Map();

	/** The trunks of the dense woods (#250), which belong to no tile. Reach in meters around the point */
	public getTrunks: (x: number, z: number, reach: number) => {x: number; z: number; radius: number}[] = () => [];

	/** Things that stand by themselves and block the way (the landmarks, three/landmarks.ts), each as a tile of its own */
	public readonly solids: CollisionTile[] = [];

	public constructor(private readonly getTiles: () => Iterable<CollisionTile>, private readonly tileSize: number) {
	}

	private getDoorState(id: number, isUsable: boolean): DoorState {
		if (!this.doorStates.has(id)) {
			this.doorStates.set(id, createDoorState(id, isUsable));
		}

		return this.doorStates.get(id);
	}

	private getShutterState(id: number, recipe: number): ShutterState {
		if (!this.shutterStates.has(id)) {
			const {shutter, shutterColor} = HouseRecipes[recipe];

			this.shutterStates.set(id, createShutterState(shutter === 'shutter_half', shutterColor));
		}

		return this.shutterStates.get(id);
	}

	/** Townhouses made of parts have theirs from the start, buildings of the map once they are opened */
	public getDoors(tile: CollisionTile): Door[] {
		let doors = this.doors.get(tile);

		if (doors || !tile.extrudedMesh) {
			return doors ?? [];
		}

		doors = [];

		for (const [name, {rawLOD0}] of tile.instanceBuffers) {
			const recipe = name.match(/^house(\d+)$/)?.[1];

			for (let i = 0; recipe && i < rawLOD0.length; i += 5) {
				const [x, y, z, scale, rotation] = rawLOD0.subarray(i, i + 5);
				const id = getPlaceId(x + tile.position.x, z + tile.position.z);
				const state = this.getDoorState(id, true);
				const shutter = this.getShutterState(id, +recipe);

				doors.push(createDoor('part', getPartHouseRoom(x, y, z, scale, rotation), scale, state, true, shutter));
			}
		}

		this.doors.set(tile, doors);

		return doors;
	}

	/** The door whose handle can be reached from here, or null */
	public findDoor(x: number, z: number): Door | null {
		let nearest: Door = null;
		let least = Infinity;

		for (const tile of this.getTiles()) {
			for (const door of this.getDoors(tile)) {
				const distance = Math.hypot(door.x + tile.position.x - x, door.z + tile.position.z - z) / door.scale;

				if (door.isUsable && distance < DoorReach && distance < least) {
					nearest = door;
					least = distance;
				}
			}
		}

		return nearest;
	}

	/** The door or shutter that can be reached from here, or null */
	public findHandle(x: number, z: number): DoorHandle | null {
		let nearest: DoorHandle = null;

		for (const tile of this.getTiles()) {
			for (const door of this.getDoors(tile)) {
				const [px, pz] = [x - tile.position.x, z - tile.position.z];

				// Nearly all of them are far away
				if (!door.isUsable || Math.abs(door.x - px) + Math.abs(door.z - pz) > HandleSearch) {
					continue;
				}

				const handle = getHandle(door, px, pz);

				if (handle.distance < (nearest?.distance ?? DoorReach)) {
					nearest = {...handle, x: door.x + tile.position.x, z: door.z + tile.position.z};
				}
			}
		}

		return nearest;
	}

	private getGrid(tile: CollisionTile): Grid {
		let grid = this.grids.get(tile);

		// A tile that is still loading has nothing to remember yet
		if (grid || !tile.extrudedMesh) {
			return grid;
		}

		grid = {walls: new Map(), roofs: new Map()};

		const positions = tile.extrudedMesh.positions.slice();

		// An opened building is walked into as its hollow self: its solid triangles shrink to nothing
		for (const [id, [start, size]] of tile.buildingOffsetMap ?? []) {
			if ((tile.interiors?.length || tile.cutBuildings?.size) && !tile.isBuildingVisible(id)) {
				positions.fill(0, start * 3, (start + size) * 3);
			}
		}

		for (const interior of tile.interiors ?? []) {
			for (let i = 0; i < interior.vertices.length; i += 3) {
				const corners = interior.vertices.slice(i, i + 3).map(v => v.position);

				if (!isSill(corners, interior)) {
					addTriangle(grid, corners.flat());
				}
			}
		}

		for (const vertices of tile.cutBuildings?.values() ?? []) {
			for (let i = 0; i < vertices.length; i += 3) {
				addTriangle(grid, vertices.slice(i, i + 3).flatMap(v => v.position));
			}
		}

		for (const triangles of tile.shopTriangles ?? []) {
			for (let i = 0; i + 9 <= triangles.length; i += 9) {
				addTriangle(grid, Array.from(triangles.subarray(i, i + 9)));
			}
		}

		// Furniture is in the way like a wall is
		for (const interior of tile.interiors ?? []) {
			addFurniture(grid, interior);
		}

		for (let i = 0; i + 9 <= positions.length; i += 9) {
			addTriangle(grid, Array.from(positions.subarray(i, i + 9)));
		}

		for (const [name, {rawLOD0}] of tile.instanceBuffers) {
			const match = name.match(/^house(\d+)$/);
			const box = /^scooter\d+$/.test(name) ? ScooterBox : Boxes[name];

			if (box) {
				for (let i = 0; i < rawLOD0.length; i += 5) {
					addBox(grid, box, rawLOD0, i);
				}
			}

			// Trees have their picture's number after the rotation, and their scale is their height, not a factor of the model
			if (name === 'tree') {
				for (let i = 0; i < rawLOD0.length; i += 6) {
					addBox(grid, TrunkBox, new Float32Array([rawLOD0[i], rawLOD0[i + 1], rawLOD0[i + 2], 1, rawLOD0[i + 4]]), 0);
				}
			}

			if (match) {
				for (let i = 0; i < rawLOD0.length; i += 5) {
					const [x, y, z, scale, rotation] = rawLOD0.subarray(i, i + 5);

					addHouse(grid, +match[1], x, y, z, scale, rotation);
					addShutter(grid, this.getShutterState(getPlaceId(x + tile.position.x, z + tile.position.z), +match[1]), [x, y, z, scale, rotation]);
				}
			}
		}

		for (const door of this.getDoors(tile)) {
			addDoor(grid, door);
		}

		this.grids.set(tile, grid);

		return grid;
	}

	/** Calls back with every loaded tile around the point, and the point in its coordinates */
	private forEachNear(x: number, z: number, margin: number, callback: (grid: Grid, localX: number, localZ: number, tile: CollisionTile) => void): void {
		for (const tile of [...Array.from(this.getTiles()), ...this.solids]) {
			const localX = x - tile.position.x;
			const localZ = z - tile.position.z;

			// Big buildings stick out of their tile
			if (localX < -margin || localZ < -margin || localX > this.tileSize + margin || localZ > this.tileSize + margin) {
				continue;
			}

			const grid = this.getGrid(tile);

			if (grid) {
				callback(grid, localX, localZ, tile);
			}
		}
	}

	/** Whether the buildings at the point are there yet */
	public isLoaded(x: number, z: number): boolean {
		for (const tile of this.getTiles()) {
			const localX = x - tile.position.x;
			const localZ = z - tile.position.z;

			if (localX >= 0 && localZ >= 0 && localX < this.tileSize && localZ < this.tileSize) {
				return !!tile.extrudedMesh;
			}
		}

		return false;
	}

	/**
	 * Changes the buildings of a tile. The houses that were open are opened again at once, so that whoever is in one
	 * of them stays in
	 */
	public rebuild(
		tile: CollisionTile, change: () => void, x: number, z: number, getGround: (x: number, z: number) => number | null
	): void {
		const count = tile.interiors?.length ?? 0;

		this.grids.delete(tile);
		this.buildings.delete(tile);
		this.rooms.delete(tile);
		this.doors.delete(tile);
		tile.closeInteriors?.();
		change();

		for (let i = 0; i < count && tile.interiors.length < count; i += OpenPerCall) {
			this.openNear(x, z, getGround);
		}
	}

	/** Gives the buildings around the point their door and ground floor */
	public openNear(x: number, z: number, getGround: (x: number, z: number) => number | null): void {
		let left = OpenPerCall;

		this.forEachNear(x, z, this.tileSize / 2, (grid, localX, localZ, tile) => {
			this.openPartHouses(grid, tile, localX, localZ);

			if (!tile.addInterior) {
				return;
			}

			if (!this.buildings.has(tile)) {
				const positions = tile.extrudedMesh.positions;

				this.buildings.set(tile, Array.from(tile.buildingOffsetMap, ([id, [start, size]]) => {
					let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;

					for (let i = start * 3; i < (start + size) * 3; i += 3) {
						minX = Math.min(minX, positions[i]);
						maxX = Math.max(maxX, positions[i]);
						minZ = Math.min(minZ, positions[i + 2]);
						maxZ = Math.max(maxZ, positions[i + 2]);
					}

					return {id, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, reach: Math.hypot(maxX - minX, maxZ - minZ) / 2, done: false};
				}));
			}

			const worldGround = (px: number, pz: number): number | null => getGround(px + tile.position.x, pz + tile.position.z);

			for (const building of this.buildings.get(tile)) {
				// A building drawn by the next tile is hidden in this one, and is opened there
				if (left === 0 || building.done || !tile.isBuildingVisible(building.id) ||
					Math.hypot(building.x - localX, building.z - localZ) - building.reach > OpenRadius) {
					continue;
				}

				const [start, size] = tile.buildingOffsetMap.get(building.id);
				const isNear = (px: number, pz: number, reach: number): boolean =>
					Math.hypot(px - building.x, pz - building.z) < building.reach + reach;
				const interior = openBuilding(
					tile.extrudedMesh.data, start, size, worldGround,
					getObstacles(tile).filter(o => isNear(o.x, o.z, ObstacleReach)),
					getPartHouseOutlines(tile).filter(([[px, pz]]) => isNear(px, pz, HouseDepth * 2)),
					building.id
				);

				building.done = true;

				if (interior) {
					const at = MathUtils.meters2degrees(interior.door.x + tile.position.x, interior.door.z + tile.position.z);

					// The doorway of a map building is measured in map units
					this.getDoors(tile).push(createDoor('map', interior, 1, this.getDoorState(building.id, true), true));

					// The building decides the furniture, so it stays the same
					interior.furniture = furnish(interior, building.id % 2147483646, MathUtils.getMercatorScaleFactor(at.lat));

					tile.addInterior(building.id, interior);
					this.grids.delete(tile);
					left--;
				}
			}
		});
	}

	/** The townhouses made of parts are hollow already: near ones get their floor to stand on and their furniture */
	private openPartHouses(grid: Grid, tile: CollisionTile, localX: number, localZ: number): void {
		if (!tile.interiors) {
			return;
		}

		if (!this.rooms.has(tile)) {
			this.rooms.set(tile, new Set());
		}

		const rooms = this.rooms.get(tile);

		for (const [name, {rawLOD0}] of tile.instanceBuffers) {
			if (!/^house\d+$/.test(name)) {
				continue;
			}

			for (let i = 0; i < rawLOD0.length; i += 5) {
				const [x, y, z, scale, rotation] = rawLOD0.subarray(i, i + 5);

				if (Math.hypot(x - localX, z - localZ) > (OpenRadius + HouseDepth) * scale || rooms.has(`${name}:${i}`)) {
					continue;
				}

				const room = getPartHouseRoom(x, y, z, scale, rotation);
				const worldX = x + tile.position.x;
				const worldZ = z + tile.position.z;

				rooms.add(`${name}:${i}`);

				room.furniture = furnish(room, getPlaceId(worldX, worldZ), scale);
				addFurniture(grid, room);

				room.shell = getPartHouseShell(x, y, z, scale, rotation, getPlaceId(worldX, worldZ));
				room.floor = getStandingFloor(x, z, scale, rotation);
				tile.interiors.push(room);
			}
		}
	}

	/** The floor of an opened building or the pavement of a shop under the feet, or null outside */
	public getFloorHeight(x: number, z: number, feet: number): number | null {
		for (const tile of this.getTiles()) {
			const localX = x - tile.position.x;
			const localZ = z - tile.position.z;

			for (const interior of tile.interiors ?? []) {
				if (Math.abs(interior.floorHeight - feet) < (interior.floorReach ?? FloorReach) && isOnFloor(localX, localZ, interior.floor)) {
					return interior.floorHeight;
				}
			}

			for (const {floor, floorHeight} of tile.shopFloors ?? []) {
				if (Math.abs(floorHeight - feet) < FloorReach && isOnFloor(localX, localZ, floor)) {
					return floorHeight;
				}
			}
		}

		return null;
	}

	/**
	 * A place to wake up in: inside the opened house nearest to the point, looking at its door, which is not locked.
	 * Null while there is no opened house here
	 */
	public findHome(x: number, z: number, radius: number): {x: number; z: number; floorHeight: number; yaw: number} | null {
		let home: {x: number; z: number; floorHeight: number; yaw: number} = null;
		let state: DoorState = null;
		let least = Infinity;

		for (const tile of this.getTiles()) {
			for (const {door, floor, floorHeight} of tile.interiors ?? []) {
				const [doorX, doorZ] = [door.x + tile.position.x, door.z + tile.position.z];
				const distance = Math.hypot(doorX - x, doorZ - z);

				if (distance >= least) {
					continue;
				}

				const leaf = this.getDoors(tile).find(d => d.x === door.x && d.z === door.z);

				// Deep in the room is best, a small house has less of it
				for (const depth of [3, 2.5, 2, 1.5]) {
					const [localX, localZ] = [door.x + door.inX * depth, door.z + door.inZ * depth];
					const [px, pz] = [localX + tile.position.x, localZ + tile.position.z];
					const pushed = this.push(px, pz, floorHeight, radius);

					if (leaf && isOnFloor(localX, localZ, floor) && Math.hypot(pushed.x - px, pushed.z - pz) < 0.01) {
						home = {x: px, z: pz, floorHeight, yaw: Math.atan2(-door.inZ, -door.inX)};
						state = leaf.state;
						least = distance;
						break;
					}
				}
			}
		}

		if (state) {
			state.isLocked = false;
		}

		return home;
	}

	/** The opened room the point is in, with its front door, for those who live there (#292). Null outside */
	public findRoom(x: number, z: number): {
		floorHeight: number;
		door: {x: number; z: number; inX: number; inZ: number};
		isFloor: (px: number, pz: number) => boolean;
	} | null {
		for (const tile of this.getTiles()) {
			const {x: tileX, z: tileZ} = tile.position;

			for (const {door, floor, floorHeight} of tile.interiors ?? []) {
				if (isOnFloor(x - tileX, z - tileZ, floor)) {
					return {
						floorHeight,
						door: {x: door.x + tileX, z: door.z + tileZ, inX: door.inX, inZ: door.inZ},
						isFloor: (px, pz): boolean => isOnFloor(px - tileX, pz - tileZ, floor)
					};
				}
			}
		}

		return null;
	}

	/** The ceiling of the opened room over the point, or null outside */
	public getCeilingHeight(x: number, z: number, feet: number): number | null {
		for (const tile of this.getTiles()) {
			for (const interior of tile.interiors ?? []) {
				if (Math.abs(interior.floorHeight - feet) < FloorReach &&
					isOnFloor(x - tile.position.x, z - tile.position.z, interior.floor)) {
					return interior.ceilingHeight;
				}
			}
		}

		return null;
	}

	/** Like `getCeilingHeight`, and the wall over a doorway too: the camera must not pass through it */
	public getHeadroom(x: number, z: number, feet: number): number | null {
		for (const tile of this.getTiles()) {
			for (const door of this.getDoors(tile)) {
				if (door.shutter && isRaised(door.shutter) && Math.abs(door.floorHeight - feet) < FloorReach) {
					const {along, depth} = getShutterPlace(door, x - tile.position.x, z - tile.position.z);

					if (Math.abs(along) < ShutterHalf && Math.abs(depth - 0.1) < DoorwayDepth) {
						return door.floorHeight + ShutterHeadroom * door.scale;
					}
				}
			}

			for (const {door, floorHeight} of tile.interiors ?? []) {
				if (Math.abs(floorHeight - feet) < FloorReach &&
					Math.hypot(door.x + tile.position.x - x, door.z + tile.position.z - z) < DoorwayDepth) {
					return floorHeight + DoorHeight;
				}
			}
		}

		return this.getCeilingHeight(x, z, feet);
	}

	/** Height of the highest roof over the point, or null under open sky */
	public getRoofHeight(x: number, z: number): number | null {
		let highest: number = null;

		this.forEachNear(x, z, this.tileSize / 2, (grid, localX, localZ) => {
			const key = getKey(Math.floor(localX / CellSize), Math.floor(localZ / CellSize));

			for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of grid.roofs.get(key) ?? []) {
				const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
				const u = ((bz - cz) * (localX - cx) + (cx - bx) * (localZ - cz)) / d;
				const v = ((cz - az) * (localX - cx) + (ax - cx) * (localZ - cz)) / d;

				if (u >= 0 && v >= 0 && u + v <= 1) {
					const height = u * ay + v * by + (1 - u - v) * cy;
					highest = highest === null ? height : Math.max(highest, height);
				}
			}
		});

		return highest;
	}

	public isIndoors(x: number, z: number, ground: number): boolean {
		const roof = this.getRoofHeight(x, z);

		return roof !== null && roof > ground + MinRoofHeight;
	}

	/** The nearest point under open sky, for a click on a roof */
	public findOutdoors(x: number, z: number, getGround: (x: number, z: number) => number | null, radius: number): {x: number; z: number} {
		for (let distance = 0; distance <= MaxSearchRadius; distance += SearchStep) {
			const count = Math.max(1, Math.ceil(distance * 2 * Math.PI / SearchStep));

			for (let i = 0; i < count; i++) {
				const angle = i / count * 2 * Math.PI;
				const point = {x: x + Math.cos(angle) * distance, z: z + Math.sin(angle) * distance};
				const ground = getGround(point.x, point.z);

				if (ground === null || this.isIndoors(point.x, point.z, ground)) {
					continue;
				}

				// Room for the whole person, not only the middle
				const pushed = this.push(point.x, point.z, ground, radius);

				if (Math.hypot(pushed.x - point.x, pushed.z - point.z) < 0.01) {
					return point;
				}
			}
		}

		return null;
	}

	/** Moves a circle standing at this height out of the walls it touches */
	public push(x: number, z: number, feet: number, radius: number): {x: number; z: number} {
		const point = {x, z};

		this.forEachNear(x, z, this.tileSize / 2, (grid, _x, _z, tile) => {
			const localX = point.x - tile.position.x;
			const localZ = point.z - tile.position.z;
			const walls = new Set<Wall>();

			for (let i = Math.floor((localX - radius) / CellSize); i <= Math.floor((localX + radius) / CellSize); i++) {
				for (let j = Math.floor((localZ - radius) / CellSize); j <= Math.floor((localZ + radius) / CellSize); j++) {
					grid.walls.get(getKey(i, j))?.forEach(wall => walls.add(wall));
				}
			}

			let px = localX;
			let pz = localZ;

			// More than one pass: pushed out of one wall in a corner, the person can land inside the next
			for (let pass = 0; pass < 3; pass++) {
			for (const {ax, az, bx, bz, bottom, top, isThere, thing} of walls) {
				if (thing && thing.buffer[thing.at + 3] === 0) {
					continue;
				}

				if (isThere && !isThere()) {
					continue;
				}

				// Low enough to step over, or high enough to walk under
				if (top < feet + StepHeight || bottom > feet + MinRoofHeight) {
					continue;
				}

				const dx = bx - ax;
				const dz = bz - az;
				const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
				const offsetX = px - ax - dx * t;
				const offsetZ = pz - az - dz * t;
				const distance = Math.hypot(offsetX, offsetZ);

				if (distance > 1e-6 && distance < radius) {
					px += offsetX / distance * (radius - distance);
					pz += offsetZ / distance * (radius - distance);
				} else if (distance <= 1e-6) {
					// Dead centre on the wall line: out along its normal, either side beats inside the wall
					const length = Math.hypot(dx, dz) || 1;

					px += -dz / length * radius;
					pz += dx / length * radius;
				}
			}
			}

			point.x = tile.position.x + px;
			point.z = tile.position.z + pz;
		});

		for (const trunk of this.getTrunks(point.x, point.z, 1)) {
			const [dx, dz] = [point.x - trunk.x, point.z - trunk.z];
			const distance = Math.hypot(dx, dz);
			const apart = trunk.radius + radius;

			if (distance > 1e-6 && distance < apart) {
				point.x += dx / distance * (apart - distance);
				point.z += dz / distance * (apart - distance);
			}
		}

		return point;
	}

	/** Whether a straight line between two points, `y` in map height, meets no wall. Doors count the way they stand */
	public isClear(from: {x: number; y: number; z: number}, to: {x: number; y: number; z: number}): boolean {
		let isClear = true;

		this.forEachNear(from.x, from.z, this.tileSize / 2, (grid, ax, az) => {
			const dx = to.x - from.x;
			const dz = to.z - from.z;
			const steps = Math.ceil(Math.hypot(dx, dz) / (CellSize / 4)) || 1;
			const walls = new Set<Wall>();

			for (let i = 0; i <= steps; i++) {
				const key = getKey(Math.floor((ax + dx * i / steps) / CellSize), Math.floor((az + dz * i / steps) / CellSize));

				grid.walls.get(key)?.forEach(wall => walls.add(wall));
			}

			for (const {ax: wx, az: wz, bx, bz, bottom, top, isThere, thing} of walls) {
				if (thing && thing.buffer[thing.at + 3] === 0) {
					continue;
				}

				if (!isClear || isThere && !isThere()) {
					continue;
				}

				const ex = bx - wx;
				const ez = bz - wz;
				const cross = dx * ez - dz * ex;

				if (Math.abs(cross) < 1e-9) {
					continue;
				}

				// how far along the line, and how far along the wall
				const along = ((wx - ax) * ez - (wz - az) * ex) / cross;
				const across = ((wx - ax) * dz - (wz - az) * dx) / cross;
				const y = from.y + (to.y - from.y) * along;

				isClear = !(along > 0 && along < 1 && across >= 0 && across <= 1 && y > bottom && y < top);
			}
		});

		return isClear;
	}

	/**
	 * Whether the light reaches a point at the height of the chest or the hands. Houses are in its way, trees are not
	 * @param toLight of length 1
	 */
	public isLit(point: {x: number; y: number; z: number}, toLight: {x: number; y: number; z: number}): boolean {
		if (toLight.y <= 0) {
			return false;
		}

		const along = (distance: number): {x: number; y: number; z: number} => ({
			x: point.x + toLight.x * distance, y: point.y + toLight.y * distance, z: point.z + toLight.z * distance
		});

		if (!this.isClear(point, along(ShadeReach))) {
			return false;
		}

		// No wall in between, but maybe a ceiling: is there still a house overhead where the light comes through its height?
		const ceiling = along(Math.min(ShadeReach, CeilingAbove / toLight.y));
		const roof = this.getRoofHeight(ceiling.x, ceiling.z);

		return roof === null || roof < ceiling.y;
	}
}
