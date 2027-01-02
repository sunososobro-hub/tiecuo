import type {GLBGeometry} from "~/app/objects/models/parseGLB";
import type {FittingName, RoomShell, ShellWall} from "~/app/world/interiors/roomShell";
import {PaintOut} from "~/app/world/interiors/wallCorners";
import {createRandom} from "../../street/interior";

// The triangles of the insides of rooms (interiors.ts): no three.js here, so it can be tested

export type SurfaceName = 'wall' | 'wood' | 'tile' | 'plain' | 'glass' | 'bright';

export interface Surface {
	position: number[];
	uv: number[];
	/** Linear RGB */
	color: number[];
}

/** What a room is drawn with, one surface for each material, ready to be put together with others (#598) */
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

/** Numbers of one kind, in memory that is used again for the next room */
class Growing {
	private data = new Float32Array(3072);
	private length = 0;

	/** Makes space for so many more and says where they go: `values` may be another array after this */
	public take(count: number): number {
		const at = this.length;

		this.length += count;

		if (this.length > this.data.length) {
			const larger = new Float32Array(Math.max(this.length, this.data.length * 2));

			larger.set(this.data);
			this.data = larger;
		}

		return at;
	}

	public get values(): Float32Array {
		return this.data;
	}

	public finish(): Float32Array {
		const values = this.data.slice(0, this.length);

		this.length = 0;

		return values;
	}
}

type GrowingRoom = Record<SurfaceName, Record<keyof Surface, Growing>>;

const SurfaceNames: SurfaceName[] = ['wall', 'wood', 'tile', 'plain', 'glass', 'bright'];

const createGrowing = (): GrowingRoom => Object.fromEntries(SurfaceNames.map(name => (
	[name, {position: new Growing(), uv: new Growing(), color: new Growing()}]
))) as GrowingRoom;

/** Of the last finished room. Two rooms may be under way at once: then the second makes its own */
let spare: GrowingRoom = null;

// The up to four corners that are being worked out. A room has ten thousands of them, and a small list for each made the
// browser stop to clean up (#598). Never kept over a `yield`: another room may go on there
const cornerAt = new Float64Array(4 * 3);
const cornerUV = new Float64Array(4 * 2);
const cornerColor = new Float64Array(4 * 3);

function setCorner(corner: number, x: number, y: number, z: number, u: number, v: number): void {
	cornerAt[corner * 3] = x;
	cornerAt[corner * 3 + 1] = y;
	cornerAt[corner * 3 + 2] = z;
	cornerUV[corner * 2] = u;
	cornerUV[corner * 2 + 1] = v;
}

function setColor(corner: number, r: number, g: number, b: number): void {
	cornerColor[corner * 3] = r;
	cornerColor[corner * 3 + 1] = g;
	cornerColor[corner * 3 + 2] = b;
}

/** One triangle of the corners, turned so that its front is where the normal points */
function addTriangle(surface: GrowingRoom[SurfaceName], a: number, b: number, c: number, nx: number, ny: number, nz: number): void {
	const p = cornerAt;
	const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
	const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
	const isBack = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0;
	const positionAt = surface.position.take(9), uvAt = surface.uv.take(6), colorAt = surface.color.take(9);
	const position = surface.position.values, uv = surface.uv.values, color = surface.color.values;

	for (let i = 0; i < 3; i++) {
		const corner = i === 0 ? a : (i === 1) === isBack ? c : b;

		for (let k = 0; k < 3; k++) {
			position[positionAt + i * 3 + k] = cornerAt[corner * 3 + k];
			color[colorAt + i * 3 + k] = cornerColor[corner * 3 + k];
		}

		uv[uvAt + i * 2] = cornerUV[corner * 2];
		uv[uvAt + i * 2 + 1] = cornerUV[corner * 2 + 1];
	}
}

function *addRoom(surfaces: GrowingRoom, shell: RoomShell, models: RoomModels): Generator<void> {
	const {walls, floor, ceiling, floorHeight, ceilingHeight, openings, unit} = shell;
	const colors = getRoomColors(shell.seed);
	const lamps = getLamps(floor, unit);
	const height = ceilingHeight - floorHeight || 1;

	/** Brighter near a lamp, darker where surfaces meet */
	const light = (x: number, y: number, z: number, corner: number): number => {
		let sum = 0;

		for (let i = 0; i < lamps.length; i++) {
			sum += 1 / (1 + (Math.hypot(x - lamps[i][0], z - lamps[i][1]) / (2.4 * unit)) ** 2);
		}

		const lamp = Math.min(1, sum);
		const meet = 0.62 + 0.38 * Math.min(1, corner / (0.8 * unit));
		const low = 0.82 + 0.18 * Math.min(1, Math.max(0, (y - floorHeight) / height));

		return (0.42 + 0.5 * lamp) * meet * low;
	};

	const alongOf = ({ax, az, bx, bz, inX, inZ}: ShellWall): {length: number; at: (s: number, y: number, out: number) => number[]} => {
		const length = Math.hypot(bx - ax, bz - az);
		const dx = (bx - ax) / (length || 1), dz = (bz - az) / (length || 1);

		return {length, at: (s, y, out): number[] => [ax + dx * s + inX * out, y, az + dz * s + inZ * out]};
	};

	/** A rectangle of one color */
	function addPanel(corners: number[][], [r, g, b]: number[], [nx, ny, nz]: number[]): void {
		corners.forEach(([x, y, z], i) => {
			setCorner(i, x, y, z, 0, 0);
			setColor(i, r, g, b);
		});
		addTriangle(surfaces.plain, 0, 1, 2, nx, ny, nz);
		addTriangle(surfaces.plain, 0, 2, 3, nx, ny, nz);
	}

	/**
	 * A model standing on a wall: x along it, y up, z out into the room. `color` replaces the color of tinted parts
	 */
	function place(
		model: GLBGeometry, origin: number[], right: number[], forward: number[], scale: number[], color: number, shade: number,
		skipped: string = null
	): void {
		const {indices, position, normal, color: ownColor, tint: isTinted} = model;
		const tint = rgb(color);
		const sky = rgb(SkyColor);

		for (const {start, count, name} of model.parts) {
			if (name === skipped) {
				continue;
			}

			const target: SurfaceName = name === 'glass' ? 'glass' : name === 'Tube' ? 'bright' : 'plain';

			for (let i = start; i < start + count; i += 3) {
				let sumX = 0, sumY = 0, sumZ = 0;

				for (let corner = 0; corner < 3; corner++) {
					const index = indices[i + corner];
					const at = index * 3;
					const x = position[at] * scale[0], y = position[at + 1] * scale[1], z = position[at + 2] * scale[2];
					const nx = normal[at], ny = normal[at + 1], nz = normal[at + 2];

					sumX += right[0] * nx + forward[0] * nz;
					sumY += ny;
					sumZ += right[1] * nx + forward[1] * nz;
					setCorner(corner, origin[0] + right[0] * x + forward[0] * z, origin[1] + y, origin[2] + right[1] * x + forward[1] * z, 0, 0);

					if (target === 'glass') {
						setColor(corner, sky[0], sky[1], sky[2]);
					} else if (target === 'bright') {
						setColor(corner, 1.15, 1.1, 1.0);
					} else {
						// faces looking down or away are a little darker, so the shape reads without any sun
						const facing = shade * (0.86 + 0.1 * ny + 0.04 * Math.abs(nz));

						if (isTinted[index]) {
							setColor(corner, tint[0] * facing, tint[1] * facing, tint[2] * facing);
						} else {
							setColor(corner, ownColor[at] * facing, ownColor[at + 1] * facing, ownColor[at + 2] * facing);
						}
					}
				}

				addTriangle(surfaces[target], 0, 1, 2, sumX, sumY, sumZ);
			}
		}
	}

	for (const [index, wall] of walls.entries()) {
		const {length, at} = alongOf(wall);

		if (length < 0.05) {
			continue;
		}

		const {ax, az, inX, inZ} = wall;
		const holes = openings.filter(o => o.wall === index);
		const [tintR, tintG, tintB] = rgb(colors.wall);
		const meter = PictureMeters.wall * unit;
		const right = [(wall.bx - wall.ax) / length, (wall.bz - wall.az) / length];
		const out = PaintOut * unit;

		// Windows stand in front of the paint
		for (const [s0, s1, y0, y1] of cutWall(length, floorHeight, ceilingHeight, holes.filter(h => h.kind !== 'window'))) {
			const columns = Math.ceil((s1 - s0) / (Cell * unit));
			const rows = Math.ceil((y1 - y0) / (Cell * unit));

			for (let i = 0; i < columns; i++) {
				for (let j = 0; j < rows; j++) {
					for (let corner = 0; corner < 4; corner++) {
						const s = s0 + (s1 - s0) * (corner === 1 || corner === 2 ? i + 1 : i) / columns;
						const y = y0 + (y1 - y0) * (corner > 1 ? j + 1 : j) / rows;
						const x = ax + right[0] * s + inX * out, z = az + right[1] * s + inZ * out;
						const meets = Math.min(s, length - s, Math.min(y - floorHeight, ceilingHeight - y) + 0.25 * unit);
						const lit = light(x, y, z, meets + 0.15 * unit);
						const grime = 0.72 + 0.28 * Math.min(1, (y - floorHeight) / (0.9 * unit)) + 0.05 * Math.sin(s * 12.9898 + y * 78.233);

						setCorner(corner, x, y, z, s / meter, (ceilingHeight - y) / meter);
						setColor(corner, tintR * lit * grime, tintG * lit * grime, tintB * lit * grime);
					}

					addTriangle(surfaces.wall, 0, 1, 2, inX, 0, inZ);
					addTriangle(surfaces.wall, 0, 2, 3, inX, 0, inZ);
				}

				yield;
			}
		}

		const inward = [inX, inZ];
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
					addPanel([at(p[0], p[1], front), at(q[0], q[1], front), at(q[0], q[1], back), at(p[0], p[1], back)], trim, normal);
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
		const [r, g, b] = rgb(color);
		const lightHeight = up > 0 ? floorHeight + height * 0.7 : ceilingHeight;
		/** Six numbers for each triangle, the next one last */
		const waiting = triangles.flat(2);

		const addCorner = (corner: number, x: number, z: number): void => {
			let nearest = Infinity;

			for (let i = 0; i < walls.length; i++) {
				nearest = Math.min(nearest, distanceToWall(x, z, walls[i]));
			}

			const value = light(x, lightHeight, z, nearest + 0.15 * unit);

			setCorner(corner, x, y, z, x / (meters * unit), z / (meters * unit));
			setColor(corner, r * value, g * value, b * value);
		};

		for (let done = 0; waiting.length > 0;) {
			const cz = waiting.pop(), cx = waiting.pop(), bz = waiting.pop(), bx = waiting.pop(), az = waiting.pop(), ax = waiting.pop();
			const ab = Math.hypot(bx - ax, bz - az), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(ax - cx, az - cz);
			const longest = Math.max(ab, bc, ca);

			// In two at the middle of its longest side
			if (longest > Cell * 1.5 * unit) {
				if (ab === longest) {
					const x = (ax + bx) / 2, z = (az + bz) / 2;

					waiting.push(ax, az, x, z, cx, cz, x, z, bx, bz, cx, cz);
				} else if (bc === longest) {
					const x = (bx + cx) / 2, z = (bz + cz) / 2;

					waiting.push(bx, bz, x, z, ax, az, x, z, cx, cz, ax, az);
				} else {
					const x = (cx + ax) / 2, z = (cz + az) / 2;

					waiting.push(cx, cz, x, z, bx, bz, x, z, ax, az, bx, bz);
				}

				continue;
			}

			addCorner(0, ax, az);
			addCorner(1, bx, bz);
			addCorner(2, cx, cz);
			addTriangle(surfaces[name], 0, 1, 2, 0, up, 0);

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
		addPanel(corners, rgb(CeilingColor).map(v => v * 0.55), normal);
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
	const surfaces = spare ?? createGrowing();

	spare = null;

	yield* addRoom(surfaces, shell, models);

	const packed = {} as PackedRoom;

	for (const name of SurfaceNames) {
		const {position, uv, color} = surfaces[name];

		packed[name] = {position: position.finish(), uv: uv.finish(), color: color.finish()};
		yield;
	}

	spare = surfaces;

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
