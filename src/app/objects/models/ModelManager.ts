import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import ModelLibrary from "~/app/world/ModelLibrary";
import ModelPalette, {linearToSRGB} from "~/app/objects/models/ModelPalette";
import {paintScooter, ScooterColors} from "~/lib/tile-processing/tile3d/taiwan/scooterColors";

export interface ModelSourceBuffers {
	position: Float32Array;
	normal: Float32Array;
	uv: Float32Array;
	/** sRGB, multiplied with the palette. For models whose color changes smoothly */
	color?: Float32Array;
	indices: Uint32Array;
	boundingBox: AABB3D;
}

export default class ModelManager {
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

	public static async loadModel(name: string): Promise<ModelSourceBuffers> {
		const {position, normal, color, indices} = await ModelLibrary.loadModel(name);

		return {
			position,
			normal,
			uv: ModelPalette.getUVs(color),
			indices,
			boundingBox: ModelLibrary.getBoundingBox(name)
		};
	}

	/**
	 * The library's copy of a model that is also built in code, colored like the built one.
	 * The built one stays in use when this fails.
	 */
	public static async loadCopy(name: string, built: ModelSourceBuffers): Promise<ModelSourceBuffers> {
		const {position, normal, color, indices} = await ModelLibrary.loadModel(name);

		return {
			position,
			normal,
			uv: ModelPalette.getUVs(new Float32Array(color.length).fill(1)),
			color: color.map(linearToSRGB),
			indices,
			boundingBox: built.boundingBox
		};
	}

	/** The scooter in every one of its colors, in the order of `ScooterColors` */
	public static async loadScooters(): Promise<ModelSourceBuffers[]> {
		const {position, normal, color, indices} = await ModelLibrary.loadModel('scooter');
		const boundingBox = ModelLibrary.getBoundingBox('scooter');

		return ScooterColors.map((_, i) => ({
			position, normal, indices, boundingBox, uv: ModelPalette.getUVs(paintScooter(color, i))
		}));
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
