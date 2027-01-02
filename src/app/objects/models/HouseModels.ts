import {getRoutes, getSurfaceAttributes, SurfaceAttributes} from "~/app/surfaces/surfaceRoutes";
import houseParts from '~/resources/houseParts.json';
import ModelLibrary from "~/app/world/ModelLibrary";
import ModelPalette, {linearToSRGB} from "~/app/objects/models/ModelPalette";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import {GLBGeometry} from "~/app/objects/models/parseGLB";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import SeededRandom from "~/lib/math/SeededRandom";
import {Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import {
	ArcadeDepth,
	getHouseHeight,
	HouseDepth,
	HouseGroundFloor,
	HouseRecipe,
	HouseRecipes,
	HouseUpperFloor,
	HouseWidth
} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

/** x, y, z, turn in degrees */
type Pose = [number, number, number, number?];
type Point = [number, number, number];

interface NamedModel {
	name: Tile3DInstanceType;
	model: ModelSourceBuffers;
}

/** The closed ground floor and the walls with marks baked in: `room_open` and `shell_plain` are used in their place */
const Replaced = ['room', 'shell'];
const Parts = houseParts as unknown as Record<string, {sockets: Record<string, Pose[]>}>;
const Half = HouseWidth / 2;
const FoundationDepth = 4;

const Cement = 0xB3B0A7;
const Trim = 0xC4C0B4;
const RoofFloor = 0x5F8A74;
const Glass = 0x33454B;
const Shade = 0x8E8A80;
export const StairHouse = 0xD9D4C6;
const Steel = 0xC9CFD1;
/** Average brightness of the dirt on detailed walls, so houses keep their color when the level of detail changes */
const DirtBrightness = 0.86;
/** A u below zero tells `three/materials.ts` that this vertex is on a wall with ceramic tiles */
const TiledOffset = 8;

export const toLinear = (hex: number): Point => <Point>[16, 8, 0].map(shift => {
	const value = (hex >> shift & 255) / 255;
	return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});
const add = (a: Pose, b: Pose): Pose => [a[0] + b[0], a[1] + b[1], a[2] + b[2], b[3] ?? a[3]];

export class HouseBuilder {
	private readonly position: number[] = [];
	private readonly normal: number[] = [];
	private readonly color: number[] = [];
	private readonly indices: number[] = [];
	private readonly tiled: boolean[] = [];
	/** Only of parts that have a surface; vertices of the rest stay zero */
	private readonly surfaceAt: {first: number; surface: SurfaceAttributes}[] = [];

	/** What is painted in the color of the wall gets tiles; null for things without a wall */
	public constructor(private readonly wall: number | null) {
	}

	/** A part from the library */
	public addPart(part: GLBGeometry, [x, y, z, turn = 0]: Pose, tint: number, surface?: SurfaceAttributes): void {
		const angle = turn * Math.PI / 180;
		const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
		const first = this.position.length / 3;
		const tintColor = toLinear(tint);

		for (let i = 0; i < part.position.length; i += 3) {
			const [px, py, pz] = part.position.subarray(i, i + 3);
			const [nx, ny, nz] = part.normal.subarray(i, i + 3);

			this.position.push(x + px * cos + pz * sin, y + py, z - px * sin + pz * cos);
			this.normal.push(nx * cos + nz * sin, ny, -nx * sin + nz * cos);

			this.tiled.push(tint === this.wall && Boolean(part.tint[i / 3]));

			for (let k = 0; k < 3; k++) {
				this.color.push(part.color[i + k] * (part.tint[i / 3] ? tintColor[k] : 1));
			}
		}

		for (const index of part.indices) {
			this.indices.push(first + index);
		}

		if (surface) {
			this.surfaceAt.push({first, surface});
		}
	}

	private buildSurface(): SurfaceAttributes | undefined {
		if (this.surfaceAt.length === 0) {
			return undefined;
		}

		const uv = new Float32Array(this.position.length / 3 * 2);
		const mask = new Float32Array(this.position.length / 3);

		for (const {first, surface} of this.surfaceAt) {
			uv.set(surface.uv, first * 2);
			mask.set(surface.mask, first);
		}

		return {uv, mask};
	}

	/** Counter-clockwise when seen from the front */
	public addQuad(points: [Point, Point, Point, Point], color: number, brightness: number = 1): void {
		const [a, b, c] = points;
		const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
		const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
		const length = Math.hypot(...n) || 1;
		const first = this.position.length / 3;
		const linear = toLinear(color).map(x => x * brightness);

		for (const point of points) {
			this.position.push(...point);
			this.normal.push(n[0] / length, n[1] / length, n[2] / length);
			this.color.push(...linear);
			this.tiled.push(color === this.wall);
		}

		this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
	}

	/** Counter-clockwise when seen from the front */
	public addTriangle([a, b, c]: [Point, Point, Point], color: number): void {
		this.addQuad([a, b, c, c], color);
		// The second half of the quad is empty
		this.indices.length -= 3;
	}

	/** Sides are named left, right, back, front, top, down; `skip` holds their first letters */
	public addBox([x0, y0, z0]: Point, [x1, y1, z1]: Point, color: number, brightness: number = 1, skip: string = 'd'): void {
		const sides: Record<string, [Point, Point, Point, Point]> = {
			f: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
			b: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
			l: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
			r: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]],
			t: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
			d: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]
		};

		for (const [side, points] of Object.entries(sides)) {
			if (!skip.includes(side)) {
				this.addQuad(points, color, brightness);
			}
		}
	}

	public build(boundingBox: AABB3D): ModelSourceBuffers {
		const uv = ModelPalette.getUVs(new Float32Array(this.color.length).fill(1));
		this.tiled.forEach((isTiled, i) => {
			if (isTiled) {
				uv[i * 2] -= TiledOffset;
			}
		});

		return {
			position: new Float32Array(this.position),
			normal: new Float32Array(this.normal),
			uv,
			color: new Float32Array(this.color).map(x => linearToSRGB(Math.min(1, Math.max(0, x)))),
			indices: new Uint32Array(this.indices),
			boundingBox,
			surface: this.buildSurface()
		};
	}
}

/** Parts of the library put together as one model, each moved out of the wall by so many meters; what is to be painted gets this color */
export function joinParts(parts: {part: GLBGeometry; out: number}[], tint: number): ModelSourceBuffers {
	const builder = new HouseBuilder(null);
	const [min, max] = [new Vec3(Infinity, Infinity, Infinity), new Vec3(-Infinity, -Infinity, -Infinity)];

	for (const {part, out} of parts) {
		builder.addPart(part, [0, 0, out], tint);
	}

	const model = builder.build(new AABB3D(min, max));

	for (let i = 0; i < model.position.length; i += 3) {
		const [x, y, z] = model.position.subarray(i, i + 3);

		min.set(Math.min(min.x, x), Math.min(min.y, y), Math.min(min.z, z));
		max.set(Math.max(max.x, x), Math.max(max.y, y), Math.max(max.z, z));
	}

	return model;
}

/** Builds the townhouses that mapmoor's `createHouses` puts on the map */
export default class HouseModels {
	private static getBoundingBox(house: HouseRecipe): AABB3D {
		return new AABB3D(
			new Vec3(-Half - 0.2, -FoundationDepth, -HouseDepth - 0.6),
			new Vec3(Half + 0.2, getHouseHeight(house) + 5, 0.9)
		);
	}

	/** What throws the shadow of one that is too far off to see more than a block */
	public static getFarBox(house: HouseRecipe): AABB3D {
		return new AABB3D(
			new Vec3(-Half, -FoundationDepth, -HouseDepth), new Vec3(Half, getHouseHeight(house) + (house.top === 'tin' ? 2.9 : 1), 0)
		);
	}

	/** All levels of detail. The nearest one starts as a copy of the middle one, until the parts are loaded */
	public static getSimpleModels(): NamedModel[] {
		return HouseRecipes.flatMap((house, i) => {
			const mid = this.buildMid(house);

			return <NamedModel[]>[
				{name: `house${i}`, model: mid},
				{name: `house${i}Mid`, model: mid},
				{name: `house${i}Far`, model: this.buildFar(house)}
			];
		});
	}

	/** The ground floor is empty and open to the stairs, which are drawn by themselves (three/interiors.ts) */
	public static async loadDetailedModels(): Promise<NamedModel[]> {
		const names = Object.keys(Parts).filter(name => !Replaced.includes(name));
		const geometries = await Promise.all(names.map(name => ModelLibrary.loadHousePart(name)));
		const parts = new Map(names.map((name, i) => [name, geometries[i]]));
		const routes = typeof location === 'undefined' ? {} : getRoutes(location.search);
		const surfaces = new Map(names.map((name, i) => [name, getSurfaceAttributes(name, geometries[i], routes)]));

		if ([...surfaces.values()].some(Boolean)) {
			await (await import("~/app/three/surfaceKit")).loadSurfaceKit();
		}

		return HouseRecipes.map((house, i) => ({
			name: <Tile3DInstanceType>`house${i}`,
			model: this.buildNear(house, i, parts, surfaces)
		}));
	}

	private static buildNear(
		house: HouseRecipe, seed: number, parts: Map<string, GLBGeometry>,
		surfaces: Map<string, SurfaceAttributes | undefined>
	): ModelSourceBuffers {
		const builder = new HouseBuilder(house.wall);
		const rnd = new SeededRandom(seed * 7919 + 17);
		const put = (name: string, pose: Pose, tint: number = 0xFFFFFF): void =>
			builder.addPart(parts.get(name), pose, tint, surfaces.get(name));
		const sockets = (part: string, kind: string): Pose[] => Parts[part].sockets[kind] ?? [];

		const room = 'room_open';
		// bare: three/houseMarks.ts paints the marks
		const shell = 'shell_plain';

		put('arcade', [0, 0, 0], house.wall);
		put(room, [0, 0, 0]);
		put('window_half', sockets(room, 'window_half')[0]);

		// The curtain below its box goes up and down, so it is drawn by itself (shutterModel.ts, DoorSystem)
		put('shutter_frame', sockets('arcade', 'shutter')[0], house.shutterColor);

		let y = HouseGroundFloor;

		for (const type of house.floors) {
			const floor: Pose = [0, y, 0];
			const front = `front_${type}`;
			const isCaged = rnd.generate() < 0.5 && type !== 'balcony';

			put(shell, floor);
			put(front, floor, house.wall);

			for (const kind of ['window_wide', 'window_half', 'door_balcony']) {
				for (const socket of sockets(front, kind)) {
					put(kind, add(floor, socket));

					if (isCaged) {
						put(kind === 'window_wide' ? 'grille_wide' : 'grille_half', add(floor, socket), house.cage);
					}
				}
			}

			// A cage takes the place of the air conditioner next to two small windows
			if (!(isCaged && type === 'two') && rnd.generate() < 0.7) {
				const unit = type !== 'balcony' && rnd.generate() < 0.3 ? 'ac_window' : 'ac_split';
				put(unit, add(floor, sockets(front, 'ac')[0]));
			}

			for (const kind of ['window_half', 'window_bath', 'ac']) {
				for (const socket of sockets(shell, kind)) {
					if (kind !== 'ac' || rnd.generate() < 0.6) {
						put(kind === 'ac' ? 'ac_split' : kind, add(floor, socket));
					}
				}
			}

			y += HouseUpperFloor;
		}

		const roof: Pose = [0, y, 0];
		put('roof_flat', roof, house.wall);

		if (house.top === 'tin') {
			put('roof_tin', roof, house.tin);
		} else {
			const stairs = add(roof, sockets('roof_flat', 'stair_house')[0]);
			put('stair_house', stairs, StairHouse);
			put('window_bath', add(stairs, sockets('stair_house', 'window_bath')[0]));

			if (house.top === 'room') {
				put('tin_room', [0, y, -3], house.tin);
				put('water_tank', add(stairs, sockets('stair_house', 'water_tank')[0]));
			} else {
				put('water_tank', [-1.2, y, -4.4]);
				put('water_tank_flat', [0.9, y, -4.4]);
			}
		}

		this.addFoundation(builder);

		return builder.build(this.getBoundingBox(house));
	}

	/** Reaches into the ground, for houses on a slope */
	private static addFoundation(builder: HouseBuilder): void {
		builder.addBox([-Half, -FoundationDepth, -HouseDepth], [Half, 0, 0], Cement, 0.7, 'td');
	}

	private static addTinRoof(builder: HouseBuilder, house: HouseRecipe, y: number, isOpen: boolean): void {
		const [eaves, ridge] = [y + 2.4, y + 3.4];
		const [x, front, back] = [Half + 0.12, 0.35, -HouseDepth - 0.25];

		builder.addQuad([[x, eaves, front], [x, eaves, back], [0, ridge, back], [0, ridge, front]], house.tin, DirtBrightness);
		builder.addQuad([[-x, eaves, back], [-x, eaves, front], [0, ridge, front], [0, ridge, back]], house.tin, DirtBrightness);
		builder.addQuad([[-x, eaves, front], [x, eaves, front], [0, ridge, front], [0, ridge, front]], house.tin, DirtBrightness);
		builder.addQuad([[x, eaves, back], [-x, eaves, back], [0, ridge, back], [0, ridge, back]], house.tin, DirtBrightness);

		if (isOpen) {
			builder.addQuad([[-x, eaves, back], [x, eaves, back], [x, eaves, front], [-x, eaves, front]], Shade, 0.5);

			for (const z of [-0.3, -HouseDepth / 2, -HouseDepth + 0.3]) {
				for (const side of [-1, 1]) {
					const px = side * (Half - 0.25);
					builder.addBox([px - 0.05, y, z - 0.05], [px + 0.05, eaves, z + 0.05], 0x6F7B80, 1, 'dt');
				}
			}
		} else {
			builder.addBox([-Half, y, -HouseDepth], [Half, eaves, 0], Shade, 0.6, 'td');
		}
	}

	private static buildMid(house: HouseRecipe): ModelSourceBuffers {
		const builder = new HouseBuilder(house.wall);
		const top = getHouseHeight(house);

		// Ground floor: two piers, a beam, and the shutter at the back of the arcade
		for (const side of [-1, 1]) {
			const [x0, x1] = side < 0 ? [-Half, -Half + 0.32] : [Half - 0.32, Half];
			builder.addBox([x0, 0, -0.5], [x1, 2.95, 0], house.wall, DirtBrightness, 'td');
		}

		builder.addBox([-Half, 2.95, -0.3], [Half, HouseGroundFloor, 0], house.wall, DirtBrightness, 't');
		builder.addQuad([[-Half, 3.25, -ArcadeDepth], [Half, 3.25, -ArcadeDepth], [Half, 3.25, -0.3], [-Half, 3.25, -0.3]], Trim, 0.6);
		builder.addQuad([[-Half, 0.15, 0.12], [Half, 0.15, 0.12], [Half, 0.15, -ArcadeDepth], [-Half, 0.15, -ArcadeDepth]], Shade, 0.9);
		builder.addBox([-Half, 0, -HouseDepth], [Half, HouseGroundFloor, -ArcadeDepth], Cement, DirtBrightness, 'tdf');
		builder.addQuad([[-Half, 0, -ArcadeDepth], [Half, 0, -ArcadeDepth], [Half, HouseGroundFloor, -ArcadeDepth], [-Half, HouseGroundFloor, -ArcadeDepth]], house.wall, 0.6);
		builder.addQuad([[-1.8, 0.15, -3.15], [1.8, 0.15, -3.15], [1.8, 2.9, -3.15], [-1.8, 2.9, -3.15]], house.shutterColor, 0.75);

		// Upper floors
		builder.addBox([-Half, HouseGroundFloor, -HouseDepth], [Half, top + 1.06, 0], Cement, DirtBrightness, 'tdf');
		builder.addQuad([[-Half, HouseGroundFloor, 0], [Half, HouseGroundFloor, 0], [Half, top + 1.06, 0], [-Half, top + 1.06, 0]], house.wall, DirtBrightness);

		house.floors.forEach((type, i) => {
			const y = HouseGroundFloor + i * HouseUpperFloor;
			const openings: [number, number, number, number][] = type === 'wide' ? [[-1.2, 1, 1.2, 2.4]] :
				(type === 'two' ? [[-1.65, 1, -0.45, 2.4], [0.45, 1, 1.65, 2.4]] : [[-1.95, 0.95, 1.95, 2.85]]);

			builder.addBox([-Half, y, 0], [Half, y + 0.16, 0.06], Trim, DirtBrightness, 'lrb');

			for (const [x0, y0, x1, y1] of openings) {
				builder.addQuad([[x0, y + y0, 0.02], [x1, y + y0, 0.02], [x1, y + y1, 0.02], [x0, y + y1, 0.02]], Glass, 0.9);

				if (type !== 'balcony') {
					builder.addBox([x0 - 0.15, y + y1 + 0.1, 0], [x1 + 0.15, y + y1 + 0.2, 0.42], Trim, DirtBrightness, 'b');
				}
			}

			const z = -HouseDepth - 0.02;

			for (const [x0, y0, x1, y1] of [[-1.6, 1, -0.4, 2.4], [0.85, 1.75, 1.55, 2.35]]) {
				builder.addQuad([[x1, y + y0, z], [x0, y + y0, z], [x0, y + y1, z], [x1, y + y1, z]], Glass, 0.9);
			}
		});

		// Roof
		builder.addQuad([[-Half, top, 0], [Half, top, 0], [Half, top, -HouseDepth], [-Half, top, -HouseDepth]], RoofFloor, 0.75);
		builder.addQuad([[Half, top, -0.1], [-Half, top, -0.1], [-Half, top + 1.06, -0.1], [Half, top + 1.06, -0.1]], Trim, 0.7);
		builder.addQuad([[-Half, top, 0.1 - HouseDepth], [Half, top, 0.1 - HouseDepth], [Half, top + 1.06, 0.1 - HouseDepth], [-Half, top + 1.06, 0.1 - HouseDepth]], Trim, 0.7);

		for (const side of [-1, 1]) {
			const x = side * (Half - 0.1);
			const [z0, z1] = side < 0 ? [0, -HouseDepth] : [-HouseDepth, 0];
			builder.addQuad([[x, top, z0], [x, top, z1], [x, top + 1.06, z1], [x, top + 1.06, z0]], Trim, 0.7);
		}

		if (house.top === 'tin') {
			this.addTinRoof(builder, house, top, true);
		} else {
			builder.addBox([-1.4, top, -11.8], [1.4, top + 2.5, -8.6], StairHouse, DirtBrightness);

			if (house.top === 'room') {
				builder.addBox([-2.1, top, -8.2], [2.1, top + 2.65, -3], house.tin, DirtBrightness);
				this.addTank(builder, 0, top + 2.5, -10.3);
			} else {
				this.addTank(builder, -1.2, top, -4.4);
			}
		}

		this.addFoundation(builder);

		return builder.build(this.getBoundingBox(house));
	}

	private static addTank(builder: HouseBuilder, x: number, y: number, z: number): void {
		const sides = 8;
		const [radius, bottom, shoulder, tip] = [0.56, y + 0.6, y + 2.05, y + 2.4];

		for (let i = 0; i < sides; i++) {
			const [a, b] = [i, i + 1].map(k => k / sides * Math.PI * 2);
			const at = (angle: number, r: number, height: number): Point => [x + Math.sin(angle) * r, height, z + Math.cos(angle) * r];

			builder.addQuad([at(a, radius, bottom), at(b, radius, bottom), at(b, radius, shoulder), at(a, radius, shoulder)], Steel);
			builder.addQuad([at(a, radius, shoulder), at(b, radius, shoulder), at(b, 0.12, tip), at(a, 0.12, tip)], Steel);
		}

		builder.addBox([x - 0.4, y, z - 0.4], [x + 0.4, bottom, z + 0.4], 0x7F8A8E, 0.7, 'td');
	}

	private static buildFar(house: HouseRecipe): ModelSourceBuffers {
		const builder = new HouseBuilder(house.wall);
		const top = getHouseHeight(house);
		const roof = top + 1;

		builder.addBox([-Half, 0, -HouseDepth], [Half, roof, 0], Cement, DirtBrightness, 'tdf');
		builder.addQuad([[-Half, 2.95, 0], [Half, 2.95, 0], [Half, roof, 0], [-Half, roof, 0]], house.wall, DirtBrightness);
		builder.addQuad([[-Half, 0, 0], [Half, 0, 0], [Half, 2.95, 0], [-Half, 2.95, 0]], house.shutterColor, 0.35);

		house.floors.forEach((type, i) => {
			const y = HouseGroundFloor + i * HouseUpperFloor;
			const x = type === 'wide' ? 1.2 : 1.7;
			builder.addQuad([[-x, y + 1, 0.06], [x, y + 1, 0.06], [x, y + 2.4, 0.06], [-x, y + 2.4, 0.06]], Glass, 1.2);
		});

		if (house.top === 'tin') {
			this.addTinRoof(builder, house, top, false);
		} else {
			builder.addQuad([[-Half, roof, 0], [Half, roof, 0], [Half, roof, -HouseDepth], [-Half, roof, -HouseDepth]], RoofFloor, 0.75);
			builder.addBox([-1.4, roof, -11.8], [1.4, top + 2.5, -8.6], StairHouse, DirtBrightness);

			if (house.top === 'room') {
				builder.addBox([-2.1, roof, -8.2], [2.1, top + 2.65, -3], house.tin, DirtBrightness);
			}
		}

		this.addFoundation(builder);

		return builder.build(this.getBoundingBox(house));
	}
}
