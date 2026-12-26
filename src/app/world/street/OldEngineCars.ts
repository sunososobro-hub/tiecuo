import GenericInstancedObject from "~/app/objects/GenericInstancedObject";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import ModelPalette, {linearToSRGB} from "~/app/objects/models/ModelPalette";
import {GLBGeometry} from "~/app/objects/models/parseGLB";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import {CarKinds} from "~/lib/game/cars";
import {CarView} from "~/app/systems/StreetSystem";
import loadCarModel, {CarLevel} from "~/app/world/street/carModels";

/** One color for every vertex: the paint, or what the picture of the material shows there. sRGB */
async function getColors(model: GLBGeometry, paint: number[]): Promise<Float32Array> {
	const colors = new Float32Array(model.position.length);
	let pixels: ImageData = null;

	for (const {start, count, image, material} of model.parts) {
		if (image && !pixels) {
			const bitmap = await createImageBitmap(new Blob([image.bytes], {type: image.type}));
			const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D;

			context.drawImage(bitmap, 0, 0);
			pixels = context.getImageData(0, 0, bitmap.width, bitmap.height);
		}

		const painted = material.name === 'Paint' ? paint[0] : material.name === 'Accent' ? paint[1] : undefined;

		for (const i of model.indices.subarray(start, start + count)) {
			const [x, y] = image ? [0, 1].map(k => {
				const size = k ? pixels.height : pixels.width;

				return Math.min(size - 1, Math.max(0, Math.floor(model.uv[i * 2 + k] * size)));
			}) : [0, 0];

			for (let k = 0; k < 3; k++) {
				const own = painted === undefined ? linearToSRGB(material.color[k]) : (painted >> (16 - k * 8) & 255) / 255;

				colors[i * 3 + k] = own * (image ? pixels.data[(y * pixels.width + x) * 4 + k] / 255 : 1);
			}
		}
	}

	return colors;
}

const models: Map<string, Promise<GLBGeometry>> = new Map();

function getModel(name: string): Promise<GLBGeometry> {
	if (!models.has(name)) {
		models.set(name, loadCarModel(name, CarLevel.Far));
	}

	return models.get(name);
}

/** The far version of a car with its wheels on, in one paint and one piece */
async function loadStillCar(kind: number, paint: number): Promise<ModelSourceBuffers> {
	const {body, front, rear, length, paints} = CarKinds[kind];
	const [bodyModel, ...wheels] = await Promise.all([body, front.wheel, rear.wheel].map(getModel));
	const pieces = [{model: bodyModel, at: [0, 0, 0], size: 1, side: 1}];

	[front, rear].forEach(({at: [x, y, z], size = 1}, i) => {
		for (const side of [1, -1]) {
			pieces.push({model: wheels[i], at: [x * side, y, z], size, side});
		}
	});

	const position: number[] = [];
	const normal: number[] = [];
	const color: number[] = [];
	const indices: number[] = [];

	for (const {model, at, size, side} of pieces) {
		const first = position.length / 3;
		const colors = await getColors(model, paints[paint]);

		for (let i = 0; i < model.position.length; i++) {
			// the wheels on the right are turned half round
			const turn = i % 3 === 1 ? 1 : side;

			position.push(model.position[i] * size * turn + at[i % 3]);
			normal.push(model.normal[i] * turn);
			color.push(colors[i]);
		}

		for (const index of model.indices) {
			indices.push(first + index);
		}
	}

	return {
		position: new Float32Array(position),
		normal: new Float32Array(normal),
		color: new Float32Array(color),
		// white, for `color` to show as it is
		uv: ModelPalette.getUVs(new Float32Array(position.length).fill(1)),
		indices: new Uint32Array(indices),
		boundingBox: new AABB3D(new Vec3(-length / 2, 0, -length / 2), new Vec3(length / 2, 3.5, length / 2))
	};
}

/** The cars of the street for the engine that is on its way out: the far version only, wheels stand still. Goes away with it */
export default class OldEngineCars {
	private readonly objects: Map<string, GenericInstancedObject> = new Map();
	private readonly asked: Set<string> = new Set();

	public constructor(private readonly show: (name: string, object: GenericInstancedObject) => void) {
	}

	public update(cars: CarView[], originX: number, originZ: number): void {
		const lists: Map<string, number[]> = new Map(Array.from(this.objects.keys(), name => [name, []]));

		for (const {car, x, y, z, scale, heading} of cars) {
			const name = `street_car${car.kind}_${car.paint}`;

			if (!this.asked.has(name)) {
				this.asked.add(name);
				loadStillCar(car.kind, car.paint).then(model => {
					const object = new GenericInstancedObject(model);

					this.objects.set(name, object);
					this.show(name, object);
				}).catch(e => console.warn('No cars of this kind', e));
			}

			lists.get(name)?.push(x - originX, y, z - originZ, scale, heading);
		}

		for (const [name, object] of this.objects) {
			const list = lists.get(name);

			if (list.length > 0 || object.instanceCount > 0) {
				object.position.set(originX, 0, originZ);
				object.updateMatrix();
				object.updateMatrixWorld();
				object.setInstancesInterleavedBuffer(new Float32Array(list));
			}
		}
	}
}
