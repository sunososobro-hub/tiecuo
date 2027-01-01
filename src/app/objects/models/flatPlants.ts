import AABB3D from "~/lib/math/AABB3D";
import openPicture from "~/app/world/openPicture";
import ModelLibrary from "~/app/world/ModelLibrary";
import GenericInstancedObject from "~/app/objects/GenericInstancedObject";
import type {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import type {Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

// Plants of groves that are only a few pixels high: a picture that turns to the camera instead of the model (#994). The pictures and the rectangles come from
// meshmoor (docs/shots/refine/520_billboards.md there). Until the pictures are ready, or when they never come, the models stay

type Rectangle = [left: number, top: number, right: number, bottom: number];

export interface FlatPlant {
	/** What it is drawn as */
	flat: Tile3DInstanceType;
	color: string;
	/** Meters: the side of the square picture, which stands on the ground with the trunk in its middle */
	side: number;
	/** Scale of the largest ones on the map (orchard.ts in mapmoor) */
	largest: number;
	/** Makes the picture as bright as the model it takes the place of, whose undersides are dark */
	tint: [red: number, green: number, blue: number];
	/** The parts of the picture with anything in them, in pixels of 512: crown and trunk. The rest would be asked about for nothing */
	parts: Rectangle[];
}

/** By the name the map tiles have them under */
export const FlatPlants: Partial<Record<Tile3DInstanceType, FlatPlant>> = {
	acacia: {
		flat: 'acaciaFlat',
		color: 'styles/modern/realistic/billboards/farm_acacia_c.webp',
		side: 7.33,
		largest: 1.1,
		tint: [1.2, 1.22, 1],
		parts: [[49, 0, 452, 265], [170, 265, 421, 512]]
	},
	betelPalm: {
		flat: 'betelPalmFlat',
		color: 'styles/modern/realistic/billboards/farm_betel_palm_c.webp',
		side: 9.85,
		largest: 1,
		tint: [1.12, 1.1, 0.8],
		parts: [[132, 0, 374, 155], [232, 155, 282, 512]]
	}
};

const PictureSize = 512;
/** Added to the place in the picture: how the shader knows them (createFoliage in three/materials.ts) */
const CardMark = 2;
/** They are never drawn larger than about 48 pixels: more than this would be sent to the graphics card for nothing */
const WidestPicture = 128;
/** Pixels of the drawn picture: at this height and below a plant is flat */
const FlatPixels = 48;
/** The picture quality and the lens change the size of everything: only a change of so much moves the border */
const LargerBy = 1.1;
const SmallerBy = 0.8;
/** Meters the camera may go back and forth without any plant changing */
const Slack = 5;

/** Crown and trunk, upright. The shader turns them to the camera: two crossed planes look like a narrow tree from half of the sides, and hide each other */
export function createFlatModel({side, parts, tint}: Pick<FlatPlant, 'side' | 'parts' | 'tint'>, boundingBox: AABB3D): ModelSourceBuffers {
	const position: number[] = [];
	const normal: number[] = [];
	const uv: number[] = [];
	const indices: number[] = [];

	for (const [left, top, right, bottom] of parts) {
		const first = position.length / 3;

		for (const [u, v] of [[left, bottom], [right, bottom], [right, top], [left, top]]) {
			position.push((u / PictureSize - 0.5) * side, (1 - v / PictureSize) * side, 0);
			// up and out, as on the crossed pictures of the far model. Toward the camera it would be dark with the sun behind, which the model is not
			normal.push(u === left ? -0.6 : 0.6, v === top ? 0.8 : 0.5, 0.1);
			uv.push(u / PictureSize + CardMark, v / PictureSize);
		}

		indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
	}

	return {
		position: new Float32Array(position),
		normal: new Float32Array(normal),
		uv: new Float32Array(uv),
		color: new Float32Array(position.map((_, i) => tint[i % 3])),
		indices: new Uint32Array(indices),
		boundingBox
	};
}

/** Which plants are flat and from where on. The border follows the size of the picture and the camera, but not every little change of them */
export class FlatBorder {
	/** Names of the map tiles whose flat ones are on the screen, or never will be. The rest are on their way */
	private readonly shown: Set<string> = new Set();
	private readonly failed: Set<string> = new Set();
	/** Pixels high of what is one meter high and one meter away */
	private focal: number = 0;
	/** The camera, dragged along on a line of `Slack` meters */
	public readonly eye: {x: number; y: number; z: number} = {x: Infinity, y: Infinity, z: Infinity};

	/** @param fov from the bottom to the top of the picture, degrees */
	public update({x, y, z}: {x: number; y: number; z: number}, fov: number, pixels: number): void {
		const focal = pixels / 2 / Math.tan(fov * Math.PI / 360);
		const {eye} = this;
		const [dx, dy, dz] = [x - eye.x, y - eye.y, z - eye.z];
		const distance = Math.hypot(dx, dy, dz);

		if (focal > this.focal * LargerBy || focal < this.focal * SmallerBy) {
			this.focal = focal;
		}

		// not a number at the start, from nowhere
		if (!(distance < Slack * 20)) {
			Object.assign(eye, {x, y, z});
		} else if (distance > Slack) {
			const share = 1 - Slack / distance;

			eye.x += dx * share;
			eye.y += dy * share;
			eye.z += dz * share;
		}
	}

	/** Meters */
	public getDistance({side, largest}: Pick<FlatPlant, 'side' | 'largest'>): number {
		return this.focal > 0 ? side * largest * this.focal / FlatPixels : Infinity;
	}

	/** Only now do the models make room: until then both are there, or there would be a hole while the pictures are sent */
	public setShown(source: string): void {
		this.shown.add(source);
	}

	public giveUp(source: string): void {
		this.failed.add(source);
	}

	public isShown(source: string): boolean {
		return this.shown.has(source);
	}

	/** What is left of the distances one level of detail is drawn at. `from` beyond `to`: nothing */
	public getRange(name: string, source: Tile3DInstanceType, [from, to]: readonly [number, number]): [number, number] {
		const plant = FlatPlants[source];

		if (!plant) {
			return [from, to];
		}

		if (name === plant.flat) {
			return [this.failed.has(source) ? Infinity : this.getDistance(plant), to];
		}

		return [from, this.shown.has(source) ? Math.min(to, this.getDistance(plant)) : to];
	}
}

/** Fills in the flat plant. Fails when a picture does not come or cannot be read */
export async function loadFlatPlant({color, ...plant}: FlatPlant, object: GenericInstancedObject): Promise<void> {
	object.picture = await openPicture(
		new Blob([await ModelLibrary.loadRemote(color)], {type: 'image/webp'}), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'}, WidestPicture
	);
	object.foliage = 2;
	object.setModel(createFlatModel(plant, object.model.boundingBox));
}
