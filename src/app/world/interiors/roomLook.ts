import type {Vertex} from "./openBuilding";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";
import {createRandom} from "../../../street/interior";

// What one sees inside an opened ground floor: painted walls with a skirting, a tiled or wooden floor, a ceiling with
// lamps, the windows and the frame of the door. Only drawn, nothing here is bumped into (that is openBuilding.ts and
// partHouse.ts). The surfaces are painted by extruded.frag, so no picture files. The light is put into the colors here

/** A straight inner face of a wall, from a to b, with the way into the room */
export interface LinedWall {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	inX: number;
	inZ: number;
}

export interface Opening {
	/** Which of the walls */
	wall: number;
	/** From the a end, map units */
	from: number;
	to: number;
	bottom: number;
	top: number;
}

export interface RoomShape {
	walls: LinedWall[];
	/** Triangles seen from above */
	floor: number[][][];
	floorHeight: number;
	ceilingHeight: number;
	windows: Opening[];
	/** The doorway, left open in its wall */
	door: Opening | null;
	seed: number;
	localId: number;
	/** Map units in a meter */
	unit: number;
	/** Which way round the front of a triangle goes */
	winding: number;
}

const WallColors = [0xEFE8D8, 0xF2EFE7, 0xF0E2BC, 0xDCE6D4, 0xEEDDD0, 0xD9E3E8];
const TileColors = [0xD9D2C3, 0xC9BBA6, 0xB8AEA0, 0xD6C6B0, 0xA8ADA6];
const WoodColors = [0xB58452, 0x96693F, 0xC49A66];
const TrimColors = [0x8A6A4C, 0x6E5540, 0x9A9488, 0xD8D4CA];
const CeilingColor = 0xF1EFE9;
const FrameColor = 0x8C949A;
const SillColor = 0xC9C4BA;
const WoodShare = 0.4;

/** How fine the surfaces are cut, so that the light can change across them. Meters */
const Cell = 0.8;
const LampSpacing = 5;

const rgb = (color: number): number[] => [color >> 16, (color >> 8) & 0xff, color & 0xff];

export interface RoomColors {
	wall: number;
	floor: number;
	isWood: boolean;
	trim: number;
}

/** The same house looks the same every time */
export function getRoomColors(seed: number): RoomColors {
	const mixed = Math.imul((seed % 2 ** 32) ^ (seed / 2 ** 32), 0x2545F491) >>> 0;
	const random = createRandom(mixed % 2147483646 + 1);
	const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];

	random();

	const isWood = random() < WoodShare;

	return {wall: pick(WallColors), floor: pick(isWood ? WoodColors : TileColors), isWood, trim: pick(TrimColors)};
}

/** Where the lamps hang: a grid over the floor, or its middle in a small room */
function getLamps(floor: number[][][], unit: number): number[][] {
	const points = floor.flat();
	const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
	const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
	const columns = Math.max(1, Math.round((maxX - minX) / (LampSpacing * unit)));
	const rows = Math.max(1, Math.round((maxZ - minZ) / (LampSpacing * unit)));
	const lamps: number[][] = [];
	const inside = (x: number, z: number): boolean => floor.some(([[ax, az], [bx, bz], [cx, cz]]) => {
		const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
		const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
		const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;

		return u >= 0 && v >= 0 && u + v <= 1;
	});

	for (let i = 0; i < columns; i++) {
		for (let j = 0; j < rows; j++) {
			const x = minX + (maxX - minX) * (i + 0.5) / columns;
			const z = minZ + (maxZ - minZ) * (j + 0.5) / rows;

			if (inside(x, z)) {
				lamps.push([x, z]);
			}
		}
	}

	// an odd shape may miss every point of the grid
	if (!lamps.length) {
		const [a, b, c] = floor[0];

		lamps.push([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]);
	}

	return lamps;
}

function distanceToWall(x: number, z: number, {ax, az, bx, bz}: LinedWall): number {
	const dx = bx - ax, dz = bz - az;
	const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

export default function buildRoomLook(room: RoomShape): Vertex[] {
	const {walls, floor, floorHeight, ceilingHeight, windows, door, localId, unit, winding} = room;
	const colors = getRoomColors(room.seed);
	const lamps = getLamps(floor, unit);
	const vertices: Vertex[] = [];
	const height = ceilingHeight - floorHeight;

	const lampLight = (x: number, z: number): number => lamps.reduce((sum, [lx, lz]) => (
		sum + 1 / (1 + (Math.hypot(x - lx, z - lz) / (2.6 * unit)) ** 2)
	), 0);
	/** Brighter near a lamp, darker where surfaces meet */
	const light = (x: number, y: number, z: number, corner: number): number => {
		const lamp = Math.min(1, lampLight(x, z));
		const meet = 0.72 + 0.28 * Math.min(1, corner / (0.7 * unit));
		const low = 0.86 + 0.14 * Math.min(1, (y - floorHeight) / (height || 1));

		return (0.62 + 0.38 * lamp) * meet * low;
	};

	function emit(points: number[][], uv: number[][], normal: number[], textureId: number, color: number, shades: number[]): void {
		const corners = points.map((position, i) => ({
			position,
			uv: uv[i],
			normal,
			color: rgb(color).map(c => Math.round(c * shades[i])),
			textureId,
			localId
		}));
		const [a, b, c] = points;
		const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
		const front = (u[1] * v[2] - u[2] * v[1]) * normal[0] + (u[2] * v[0] - u[0] * v[2]) * normal[1] +
			(u[0] * v[1] - u[1] * v[0]) * normal[2];

		if (front * winding < 0) {
			corners.reverse();
		}

		for (let i = 2; i < corners.length; i++) {
			vertices.push(corners[0], corners[i - 1], corners[i]);
		}
	}

	/** A flat piece standing `out` in front of a wall */
	function onWall(
		wall: LinedWall, s0: number, s1: number, y0: number, y1: number, out: number,
		textureId: number, color: number, shade?: number
	): void {
		const length = Math.hypot(wall.bx - wall.ax, wall.bz - wall.az);
		const dx = (wall.bx - wall.ax) / length, dz = (wall.bz - wall.az) / length;
		const at = (s: number, y: number): number[] => [wall.ax + dx * s + wall.inX * out, y, wall.az + dz * s + wall.inZ * out];
		const points = [at(s0, y0), at(s1, y0), at(s1, y1), at(s0, y1)];
		const uv = [[s0, y0], [s1, y0], [s1, y1], [s0, y1]].map(([s, y]) => [s / unit, (y - floorHeight) / unit]);
		const shades = [[s0, y0], [s1, y0], [s1, y1], [s0, y1]].map(([s, y]) => {
			const [x, , z] = at(s, y);
			const meetsFloor = Math.min(y - floorHeight, ceilingHeight - y) + 0.25 * unit;

			return shade ?? light(x, y, z, Math.min(s, length - s, meetsFloor) + 0.15 * unit);
		});

		emit(points, uv, [wall.inX, 0, wall.inZ], textureId, color, shades);
	}

	/** A stretch of a wall in small cells, leaving out the doorway */
	function paint(wall: LinedWall, s0: number, s1: number, y0: number, y1: number): void {
		const columns = Math.ceil((s1 - s0) / (Cell * unit));
		const rows = Math.ceil((y1 - y0) / (Cell * unit));

		for (let i = 0; i < columns; i++) {
			for (let j = 0; j < rows; j++) {
				onWall(
					wall,
					s0 + (s1 - s0) * i / columns, s0 + (s1 - s0) * (i + 1) / columns,
					y0 + (y1 - y0) * j / rows, y0 + (y1 - y0) * (j + 1) / rows,
					0, ExtrudedTextures.InteriorPaint, colors.wall
				);
			}
		}
	}

	const skirting = 0.11 * unit;
	const proud = 0.012 * unit;

	walls.forEach((wall, index) => {
		const length = Math.hypot(wall.bx - wall.ax, wall.bz - wall.az);

		if (length < 0.01) {
			return;
		}

		const gap = door && door.wall === index ? door : null;
		const stretches = gap ? [[0, gap.from], [gap.to, length]] : [[0, length]];

		for (const [s0, s1] of stretches) {
			if (s1 - s0 > 0.01) {
				paint(wall, s0, s1, floorHeight, ceilingHeight);
				onWall(wall, s0, s1, floorHeight, floorHeight + skirting, proud, ExtrudedTextures.InteriorPlain, colors.trim);
			}
		}

		if (gap) {
			const from = Math.max(0, gap.from), to = Math.min(length, gap.to);

			if (ceilingHeight - gap.top > 0.01) {
				paint(wall, from, to, gap.top, ceilingHeight);
			}

			const frame = 0.09 * unit;

			for (const [s0, s1, y0, y1] of [
				[from - frame, from, floorHeight, gap.top + frame],
				[to, to + frame, floorHeight, gap.top + frame],
				[from, to, gap.top, gap.top + frame]
			]) {
				onWall(wall, s0, s1, y0, y1, proud * 2, ExtrudedTextures.InteriorPlain, colors.trim);
			}
		}
	});

	for (const {wall: index, from, to, bottom, top} of windows) {
		const wall = walls[index];
		const frame = 0.06 * unit;
		const panes = Math.max(2, Math.round((to - from) / (0.7 * unit)));
		const bar = (s0: number, s1: number, y0: number, y1: number, out: number, color: number = FrameColor): void => (
			onWall(wall, s0, s1, y0, y1, out, ExtrudedTextures.InteriorPlain, color, 0.9)
		);

		onWall(wall, from, to, bottom, top, proud, ExtrudedTextures.InteriorGlass, 0xFFFFFF, 1);
		bar(from - frame, from, bottom - frame, top + frame, proud * 3);
		bar(to, to + frame, bottom - frame, top + frame, proud * 3);
		bar(from, to, top, top + frame, proud * 3);
		bar(from - frame * 2, to + frame * 2, bottom - frame * 1.6, bottom, proud * 5, SillColor);

		for (let i = 1; i < panes; i++) {
			const s = from + (to - from) * i / panes;

			bar(s - frame * 0.35, s + frame * 0.35, bottom, top, proud * 2);
		}
	}

	// The floor and the ceiling, cut small
	const surface = (a: number[], b: number[], c: number[]): void => {
		const sides = [[a, b, c], [b, c, a], [c, a, b]];
		const [p, q, r] = sides.reduce((long, side) => (
			Math.hypot(side[1][0] - side[0][0], side[1][1] - side[0][1]) >
			Math.hypot(long[1][0] - long[0][0], long[1][1] - long[0][1]) ? side : long
		));

		if (Math.hypot(q[0] - p[0], q[1] - p[1]) > Cell * 1.5 * unit) {
			const middle = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];

			surface(p, middle, r);
			surface(middle, q, r);
			return;
		}

		const corners = [a, b, c];
		const meet = corners.map(([x, z]) => Math.min(...walls.map(wall => distanceToWall(x, z, wall))) + 0.15 * unit);
		const uv = corners.map(([x, z]) => [x / unit, z / unit]);

		emit(
			corners.map(([x, z]) => [x, floorHeight, z]), uv, [0, 1, 0],
			colors.isWood ? ExtrudedTextures.InteriorWood : ExtrudedTextures.InteriorTile, colors.floor,
			corners.map(([x, z], i) => light(x, floorHeight + height * 0.6, z, meet[i]))
		);
		emit(
			corners.map(([x, z]) => [x, ceilingHeight, z]), uv, [0, -1, 0],
			ExtrudedTextures.InteriorPaint, CeilingColor,
			corners.map(([x, z], i) => light(x, ceilingHeight, z, meet[i]))
		);
	};

	for (const [a, b, c] of floor) {
		surface(a, b, c);
	}

	for (const [x, z] of lamps) {
		const y = ceilingHeight - 0.02 * unit;
		const square = (half: number): number[][] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * half, y, z + j * half]);
		const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];

		emit(square(0.3 * unit), uv, [0, -1, 0], ExtrudedTextures.InteriorLamp, 0xFFF1D6, [1, 1, 1, 1]);
	}

	return vertices;
}
