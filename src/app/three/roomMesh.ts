import type {GLBGeometry} from "~/app/objects/models/parseGLB";
import type {FittingName, RoomShell, ShellWall} from "~/app/world/interiors/roomShell";
import {createRandom} from "../../street/interior";

// The triangles of the insides of rooms (interiors.ts): no three.js here, so it can be tested

export type SurfaceName = 'wall' | 'wood' | 'tile' | 'plain' | 'glass' | 'bright';

export interface Surface {
	position: number[];
	uv: number[];
	/** Linear RGB */
	color: number[];
}

/** What a room is drawn with, one surface for each material */
export type RoomSurfaces = Record<SurfaceName, Surface>;

/** The same, ready to be put together with others: a hundred times as fast as from plain lists (#598) */
export type PackedRoom = Record<SurfaceName, Record<keyof Surface, Float32Array>>;

export interface RoomModels extends Record<FittingName, GLBGeometry> {
	skirting: GLBGeometry;
	doorFrame: GLBGeometry;
	window: GLBGeometry;
	lamp: GLBGeometry;
}

/** What the models are built for, meters */
const [DoorModelWidth, DoorModelHeight] = [1.4, 2.4];
const [WindowModelWidth, WindowModelHeight, WindowModelBack] = [1.2, 1.4, 0.19];

/** How far a window without glass is moved into the room, from the middle of the wall */
const ViewModelOut = 0.1;

const WallColors = [0xD8C6A4, 0xDCD4C2, 0xD6BC8A, 0xB4C4AC, 0xD6BCA4, 0xAEC2D2];
const WoodColors = [0xFFFFFF, 0xD8C0A8, 0xFFF2DC];
const TileColors = [0xFFFFFF, 0xE8E4DC, 0xF2D9C4, 0xD5DDD8];
const TrimColors = [0x8A6A4C, 0x6E5540, 0x9A9488, 0xC9B79C];
const CeilingColor = 0xCFC8BA;
const WoodShare = 0.4;
const SkyColor = 0x9DB8CC;

/** How fine the surfaces are cut, so that the light can change across them. Meters */
const Cell = 0.8;
const LampSpacing = 4;
/** Triangles of a floor between two pauses */
const TrianglesPerStep = 32;
/** Meters one picture covers */
const PictureMeters = {wall: 2, wood: 1.5, tile: 2.4};

const toLinear = (c: number): number => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const rgb = (color: number): number[] => [color >> 16, (color >> 8) & 0xff, color & 0xff].map(c => toLinear(c / 255));

export function getRoomColors(seed: number): {wall: number; floor: number; isWood: boolean; trim: number} {
	const mixed = Math.imul((seed % 2 ** 32) ^ (seed / 2 ** 32), 0x2545F491) >>> 0;
	const random = createRandom(mixed % 2147483646 + 1);
	const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];

	random();

	const isWood = random() < WoodShare;

	return {wall: pick(WallColors), floor: pick(isWood ? WoodColors : TileColors), isWood, trim: pick(TrimColors)};
}

function isInside(x: number, z: number, floor: number[][][]): boolean {
	return floor.some(([[ax, az], [bx, bz], [cx, cz]]) => {
		const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
		const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
		const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;

		return u >= 0 && v >= 0 && u + v <= 1;
	});
}

/** A grid over the floor, or its middle in a small room */
export function getLamps(floor: number[][][], unit: number): number[][] {
	const points = floor.flat();
	const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
	const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
	const columns = Math.max(1, Math.round((maxX - minX) / (LampSpacing * unit)));
	const rows = Math.max(1, Math.round((maxZ - minZ) / (LampSpacing * unit)));
	const lamps: number[][] = [];

	for (let i = 0; i < columns; i++) {
		for (let j = 0; j < rows; j++) {
			const x = minX + (maxX - minX) * (i + 0.5) / columns;
			const z = minZ + (maxZ - minZ) * (j + 0.5) / rows;

			if (isInside(x, z, floor)) {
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

function distanceToWall(x: number, z: number, {ax, az, bx, bz}: ShellWall): number {
	const dx = bx - ax, dz = bz - az;
	const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/** The rectangles of a wall around its openings, as [from, to, bottom, top] */
export function cutWall(length: number, bottom: number, top: number, holes: {from: number; to: number; bottom: number; top: number}[]): number[][] {
	const marks = [0, length, ...holes.flatMap(h => [h.from, h.to])]
		.map(s => Math.max(0, Math.min(length, s))).sort((a, b) => a - b);
	const pieces: number[][] = [];

	for (let i = 0; i + 1 < marks.length; i++) {
		const [s0, s1] = [marks[i], marks[i + 1]];

		if (s1 - s0 < 0.01) {
			continue;
		}

		let y = bottom;

		for (const hole of holes.filter(h => h.from <= s0 + 0.005 && h.to >= s1 - 0.005).sort((a, b) => a.bottom - b.bottom)) {
			if (hole.bottom - y > 0.01) {
				pieces.push([s0, s1, y, hole.bottom]);
			}

			y = Math.max(y, hole.top);
		}

		if (top - y > 0.01) {
			pieces.push([s0, s1, y, top]);
		}
	}

	return pieces;
}

function *addRoom(surfaces: RoomSurfaces, shell: RoomShell, models: RoomModels): Generator<void> {
	const {walls, floor, ceiling, floorHeight, ceilingHeight, openings, unit} = shell;
	const colors = getRoomColors(shell.seed);
	const lamps = getLamps(floor, unit);
	const height = ceilingHeight - floorHeight || 1;

	/** Brighter near a lamp, darker where surfaces meet */
	const light = (x: number, y: number, z: number, corner: number): number => {
		const lamp = Math.min(1, lamps.reduce((sum, [lx, lz]) => (
			sum + 1 / (1 + (Math.hypot(x - lx, z - lz) / (2.4 * unit)) ** 2)
		), 0));
		const meet = 0.62 + 0.38 * Math.min(1, corner / (0.8 * unit));
		const low = 0.82 + 0.18 * Math.min(1, Math.max(0, (y - floorHeight) / height));

		return (0.42 + 0.5 * lamp) * meet * low;
	};

	/** One triangle, turned so that its front is where the normal points */
	function triangle(name: SurfaceName, points: number[][], uv: number[][], color: number[][], normal: number[]): void {
		const [a, b, c] = points;
		const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
		const front = (u[1] * v[2] - u[2] * v[1]) * normal[0] + (u[2] * v[0] - u[0] * v[2]) * normal[1] +
			(u[0] * v[1] - u[1] * v[0]) * normal[2];
		const surface = surfaces[name];

		for (const i of front < 0 ? [0, 2, 1] : [0, 1, 2]) {
			surface.position.push(...points[i]);
			surface.uv.push(...uv[i]);
			surface.color.push(...color[i]);
		}
	}

	const alongOf = ({ax, az, bx, bz, inX, inZ}: ShellWall): {length: number; at: (s: number, y: number, out: number) => number[]} => {
		const length = Math.hypot(bx - ax, bz - az);
		const dx = (bx - ax) / (length || 1), dz = (bz - az) / (length || 1);

		return {length, at: (s, y, out): number[] => [ax + dx * s + inX * out, y, az + dz * s + inZ * out]};
	};

	/**
	 * A model standing on a wall: x along it, y up, z out into the room. `color` replaces the color of tinted parts
	 */
	function place(
		model: GLBGeometry, origin: number[], right: number[], forward: number[], scale: number[], color: number, shade: number,
		skipped: string = null
	): void {
		const tint = rgb(color);

		for (const {start, count, name} of model.parts) {
			if (name === skipped) {
				continue;
			}

			const target: SurfaceName = name === 'glass' ? 'glass' : name === 'Tube' ? 'bright' : 'plain';

			for (let i = start; i < start + count; i += 3) {
				const points: number[][] = [], colors: number[][] = [];
				const normal = [0, 0, 0];

				for (const index of model.indices.slice(i, i + 3)) {
					const [x, y, z] = [0, 1, 2].map(k => model.position[index * 3 + k] * scale[k]);
					const [nx, ny, nz] = model.normal.slice(index * 3, index * 3 + 3);
					const n = [right[0] * nx + forward[0] * nz, ny, right[1] * nx + forward[1] * nz];
					// faces looking down or away are a little darker, so the shape reads without any sun
					const facing = shade * (0.86 + 0.1 * n[1] + 0.04 * Math.abs(nz));

					points.push([origin[0] + right[0] * x + forward[0] * z, origin[1] + y, origin[2] + right[1] * x + forward[1] * z]);
					n.forEach((v, k) => normal[k] += v);

					if (target === 'glass') {
						colors.push(rgb(SkyColor));
					} else if (target === 'bright') {
						colors.push([1.15, 1.1, 1.0]);
					} else {
						const base = model.tint[index] ? tint : [0, 1, 2].map(k => model.color[index * 3 + k]);

						colors.push(base.map(c => c * facing));
					}
				}

				triangle(target, points, [[0, 0], [0, 0], [0, 0]], colors, normal);
			}
		}
	}

	for (const [index, wall] of walls.entries()) {
		const {length, at} = alongOf(wall);

		if (length < 0.05) {
			continue;
		}

		const holes = openings.filter(o => o.wall === index);
		const tint = rgb(colors.wall);
		const meter = PictureMeters.wall * unit;

		// Windows stand in front of the paint
		for (const [s0, s1, y0, y1] of cutWall(length, floorHeight, ceilingHeight, holes.filter(h => h.kind !== 'window'))) {
			const columns = Math.ceil((s1 - s0) / (Cell * unit));
			const rows = Math.ceil((y1 - y0) / (Cell * unit));

			for (let i = 0; i < columns; i++) {
				for (let j = 0; j < rows; j++) {
					const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([c, r]) => (
						[s0 + (s1 - s0) * c / columns, y0 + (y1 - y0) * r / rows]
					));
					const points = corners.map(([s, y]) => at(s, y, 0.008 * unit));
					const uv = corners.map(([s, y]) => [s / meter, (ceilingHeight - y) / meter]);
					const shaded = corners.map(([s, y], k) => {
						const [x, , z] = points[k];
						const meets = Math.min(s, length - s, Math.min(y - floorHeight, ceilingHeight - y) + 0.25 * unit);

						const grime = 0.72 + 0.28 * Math.min(1, (y - floorHeight) / (0.9 * unit)) + 0.05 * Math.sin(s * 12.9898 + y * 78.233);
						return tint.map(v => v * light(x, y, z, meets + 0.15 * unit) * grime);
					});

					for (const corner of [[0, 1, 2], [0, 2, 3]]) {
						triangle('wall', corner.map(k => points[k]), corner.map(k => uv[k]), corner.map(k => shaded[k]), [wall.inX, 0, wall.inZ]);
					}
				}

				yield;
			}
		}

		const right = [(wall.bx - wall.ax) / length, (wall.bz - wall.az) / length];
		const inward = [wall.inX, wall.inZ];
		const shadeAt = (s: number, y: number): number => {
			const [x, , z] = at(s, y, 0);

			return Math.min(1, light(x, y, z, unit) + 0.08);
		};

		// The skirting stops at doors and gaps
		const floorHoles = holes.filter(h => h.kind !== 'window' && h.bottom < floorHeight + 0.2 * unit);

		for (const [s0, s1] of cutWall(length, 0, 1, floorHoles.map(h => ({...h, bottom: 0, top: 1})))) {
			const pieces = Math.ceil((s1 - s0) / (2 * unit));

			for (let i = 0; i < pieces; i++) {
				const width = (s1 - s0) / pieces;
				const s = s0 + width * (i + 0.5);

				place(models.skirting, at(s, floorHeight, 0.009 * unit), right, inward, [width, unit, unit], colors.trim, shadeAt(s, floorHeight + 0.5));
				yield;
			}
		}

		for (const {from, to, bottom, top, kind, depth} of holes) {
			const s = (from + to) / 2;

			if (depth) {
				// Just over the wall on this side, and a little over the middle: the room behind draws the other half
				const [front, back] = [0.01 * unit, -depth - 0.002 * unit];
				const trim = rgb(colors.trim).map(v => v * 0.75 * shadeAt(s, floorHeight + unit));

				for (const [p, q, normal] of [
					[[from, floorHeight], [from, top], [right[0], 0, right[1]]],
					[[to, floorHeight], [to, top], [-right[0], 0, -right[1]]],
					[[from, top], [to, top], [0, -1, 0]]
				]) {
					const points = [at(p[0], p[1], front), at(q[0], q[1], front), at(q[0], q[1], back), at(p[0], p[1], back)];

					for (const corner of [[0, 1, 2], [0, 2, 3]]) {
						triangle('plain', corner.map(k => points[k]), [[0, 0], [0, 0], [0, 0]], [trim, trim, trim], normal);
					}
				}
			}

			if (kind === 'door') {
				place(
					models.doorFrame, at(s, floorHeight, 0.01 * unit), right, inward,
					[(to - from) / DoorModelWidth, (top - floorHeight) / DoorModelHeight, unit], colors.trim, shadeAt(s, floorHeight + 1.5 * unit)
				);
			} else if (kind === 'window') {
				const scale = [(to - from) / WindowModelWidth, (top - bottom) / WindowModelHeight, unit];

				place(models.window, at(s, bottom, (WindowModelBack + 0.012) * unit), right, inward, scale, colors.trim, 1);
			} else if (kind === 'view') {
				// In the hole, behind the glass of the outside: from in here one looks through that
				const scale = [(to - from) / WindowModelWidth, (top - bottom) / WindowModelHeight, unit];

				place(models.window, at(s, bottom, ViewModelOut * unit), right, inward, scale, colors.trim, 0.9, 'glass');
			}

			yield;
		}

		yield;
	}

	// The floor and the ceiling, cut small
	function *cover(triangles: number[][][], y: number, up: number, name: SurfaceName, color: number, meters: number): Generator<void> {
		const tint = rgb(color);
		const waiting = [...triangles];

		for (let done = 0; waiting.length > 0;) {
			const [a, b, c] = waiting.pop();
			const [p, q, r] = [[a, b, c], [b, c, a], [c, a, b]].reduce((long, side) => (
				Math.hypot(side[1][0] - side[0][0], side[1][1] - side[0][1]) >
				Math.hypot(long[1][0] - long[0][0], long[1][1] - long[0][1]) ? side : long
			));

			if (Math.hypot(q[0] - p[0], q[1] - p[1]) > Cell * 1.5 * unit) {
				const middle = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];

				waiting.push([p, middle, r], [middle, q, r]);
				continue;
			}

			const corners = [a, b, c];
			const shaded = corners.map(([x, z]) => {
				const meets = Math.min(...walls.map(wall => distanceToWall(x, z, wall))) + 0.15 * unit;
				const value = light(x, up > 0 ? floorHeight + height * 0.7 : ceilingHeight, z, meets);

				return tint.map(v => v * value);
			});

			triangle(
				name, corners.map(([x, z]) => [x, y, z]), corners.map(([x, z]) => [x / (meters * unit), z / (meters * unit)]),
				shaded, [0, up, 0]
			);

			if (++done % TrianglesPerStep === 0) {
				yield;
			}
		}
	}

	const floorName = colors.isWood ? 'wood' : 'tile';

	yield* cover(floor, floorHeight + 0.006 * unit, 1, floorName, colors.floor, PictureMeters[floorName]);
	yield* cover(ceiling, ceilingHeight - 0.006 * unit, -1, 'wall', CeilingColor, PictureMeters.wall);

	for (const {model, at, right, forward, scale} of shell.fittings ?? []) {
		place(models[model], at, right, forward, scale, colors.wall, 0.8);
		yield;
	}

	for (const {corners, normal} of shell.panels ?? []) {
		const shade = rgb(CeilingColor).map(v => v * 0.55);

		for (const corner of [[0, 1, 2], [0, 2, 3]]) {
			triangle('plain', corner.map(k => corners[k]), [[0, 0], [0, 0], [0, 0]], [shade, shade, shade], normal);
		}
	}

	if (shell.hasLamps) {
		for (const [x, z] of lamps) {
			place(models.lamp, [x, ceilingHeight - 0.006 * unit, z], [1, 0], [0, 1], [unit, unit, unit], colors.trim, 0.9);
			yield;
		}
	}
}

/** One room, in steps of a millisecond or so: that of a big shop takes a few hundred of them (#365) */
export default function *buildRoom(shell: RoomShell, models: RoomModels): Generator<void, PackedRoom> {
	const names: SurfaceName[] = ['wall', 'wood', 'tile', 'plain', 'glass', 'bright'];
	const surfaces = Object.fromEntries(names.map(name => [name, {position: [], uv: [], color: []}])) as unknown as RoomSurfaces;

	yield* addRoom(surfaces, shell, models);

	const packed = {} as PackedRoom;

	for (const name of names) {
		const {position, uv, color} = surfaces[name];

		packed[name] = {position: Float32Array.from(position), uv: Float32Array.from(uv), color: Float32Array.from(color)};
		yield;
	}

	return packed;
}

/** The surfaces of many rooms as one */
export function joinSurfaces(rooms: PackedRoom[], name: SurfaceName): Record<keyof Surface, Float32Array> {
	const join = (key: keyof Surface): Float32Array => {
		const joined = new Float32Array(rooms.reduce((sum, room) => sum + room[name][key].length, 0));
		let at = 0;

		for (const room of rooms) {
			joined.set(room[name][key], at);
			at += room[name][key].length;
		}

		return joined;
	};

	return {position: join('position'), uv: join('uv'), color: join('color')};
}
