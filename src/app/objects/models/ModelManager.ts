import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import ModelLibrary from "~/app/world/ModelLibrary";
import ModelPalette, {linearToSRGB} from "~/app/objects/models/ModelPalette";
import simplify from "~/app/objects/models/simplify";
import {getRoutes, getSurfaceAttributes, SurfaceAttributes} from "~/app/surfaces/surfaceRoutes";
import {foldStand, paintScooter, ScooterColors} from "~/lib/tile-processing/tile3d/taiwan/scooterColors";

export interface ModelSourceBuffers {
	position: Float32Array;
	normal: Float32Array;
	uv: Float32Array;
	/** sRGB, multiplied with the palette. For models whose color changes smoothly */
	color?: Float32Array;
	indices: Uint32Array;
	boundingBox: AABB3D;
	/** Parts of it have a shared surface (surfaces/surfaceRoutes.ts) */
	surface?: SurfaceAttributes;
}

/** What the far copy of a scooter leaves out, metres */
const ScooterFarCell = 0.1;

export interface ScooterModels {
	parked: ModelSourceBuffers;
	/** The stand is up */
	ridden: ModelSourceBuffers;
	/** Half the triangles, for either from a distance */
	far: ModelSourceBuffers;
}

export default class ModelManager {
	private static scooters: Promise<ScooterModels[]> = null;

	/** Nothing is drawn, but the size is already right, so tiles can be culled before the model is loaded */
	public static getEmptyModel(name: string): ModelSourceBuffers {
		return {
			position: new Float32Array(9),
			normal: new Float32Array(9),
			uv: new Float32Array(6),
			indices: new Uint32Array([0, 1, 2]),
			boundingBox: ModelLibrary.getBoundingBox(name)
		};
	}

	public static async loadModel(name: string, level: 'near' | 'mid' | 'far' = 'near'): Promise<ModelSourceBuffers> {
		const model = await ModelLibrary.loadModel(name, level);
		const {position, normal, color, indices} = model;
		const surface = level === 'near' && typeof location !== 'undefined' ?
			getSurfaceAttributes(name, model, getRoutes(location.search)) : undefined;

		if (surface) {
			await (await import("~/app/three/surfaceKit")).loadSurfaceKit();
		}

		return {
			surface,
			position,
			normal,
			uv: ModelPalette.getUVs(color),
			indices,
			boundingBox: ModelLibrary.getBoundingBox(name)
		};
	}

	/** The same model after a fire (#1148): soot over its own colors, in patches */
	public static async loadBurnt(name: string): Promise<ModelSourceBuffers> {
		const {position, normal, color, indices} = await ModelLibrary.loadModel(name, 'mid');
		const sooty = color.map((value, i) => {
			const at = i - i % 3;
			const [x, y, z] = [position[at], position[at + 1], position[at + 2]];
			const patch = 0.5 + 0.25 * (Math.sin(x * 1.9 + y * 1.1) + Math.sin(y * 2.3 - z * 1.7 + x * 0.6));

			// the ground before it less than the house
			return value * (y < 0.2 ? 0.35 : 0.05 + 0.13 * patch) + 0.004;
		});

		return {position, normal, indices, uv: ModelPalette.getUVs(sooty), boundingBox: ModelLibrary.getBoundingBox(name)};
	}

	/** Like `loadModel`, with the exact colors of the file instead of the nearest ones of the palette */
	public static async loadExactColors(name: string): Promise<ModelSourceBuffers> {
		const {position, normal, color, indices} = await ModelLibrary.loadModel(name);

		return {
			position,
			normal,
			uv: ModelPalette.getUVs(new Float32Array(color.length).fill(1)),
			color: color.map(linearToSRGB),
			indices,
			boundingBox: ModelLibrary.getBoundingBox(name)
		};
	}

	/** The scooter in every one of its colors, in the order of `ScooterColors`. Made once, for the parked and the moving ones */
	public static loadScooters(): Promise<ScooterModels[]> {
		if (!this.scooters) {
			this.scooters = this.makeScooters();
			this.scooters.catch(() => this.scooters = null);
		}

		return this.scooters;
	}

	private static async makeScooters(): Promise<ScooterModels[]> {
		const {position, normal, color, indices} = await ModelLibrary.loadModel('scooter');
		const boundingBox = ModelLibrary.getBoundingBox('scooter');
		const riddenIndices = foldStand(position, indices);

		return ScooterColors.map((_, i) => {
			const paint = paintScooter(color, i);
			const parked = {position, normal, indices, boundingBox, uv: ModelPalette.getUVs(paint)};
			const far = simplify({position, normal, color: paint.map(linearToSRGB), indices: riddenIndices}, ScooterFarCell);

			return {
				parked,
				ridden: {...parked, indices: riddenIndices},
				far: {...far, boundingBox, uv: ModelPalette.getUVs(new Float32Array(far.color.length).fill(1))}
			};
		});
	}

	/** Two crossed squares, each visible from both sides */
	public static getTreeModel(): ModelSourceBuffers {
		const position: number[] = [];
		const normal: number[] = [];
		const uv: number[] = [];
		const indices: number[] = [];

		for (let side = 0; side < 4; side++) {
			const angle = side * Math.PI / 2;
			const [nx, nz] = [Math.round(Math.sin(angle)), Math.round(Math.cos(angle))];
			const first = position.length / 3;

			for (const [u, v] of [[0, 1], [1, 1], [1, 0], [0, 0]]) {
				position.push((u - 0.5) * nz, 1 - v, -(u - 0.5) * nx);
				normal.push(nx, 0, nz);
				uv.push(u, v);
			}

			indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
		}

		return {
			position: new Float32Array(position),
			normal: new Float32Array(normal),
			uv: new Float32Array(uv),
			indices: new Uint32Array(indices),
			boundingBox: new AABB3D(new Vec3(-0.5, 0, -0.5), new Vec3(0.5, 1, 0.5))
		};
	}
}
