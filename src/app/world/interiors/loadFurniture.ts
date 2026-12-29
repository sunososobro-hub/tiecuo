import {device, Limits} from "~/app/device";
import {savesMemory} from "~/app/three/engineChoice";
import openPicture from "~/app/world/openPicture";
import createSharedPictures from "~/app/world/interiors/sharePictures";
import ModelLibrary from "../ModelLibrary";
import parseGLB, {GLBPart} from "~/app/objects/models/parseGLB";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

// Furniture comes only from the model library (R2 behind a CDN). Without it the rooms stay empty

const Shelf = 'styles/modern/realistic/';
/** What is not on that shelf's index */
const Elsewhere: Record<string, string> = {
	altar_table: 'styles/taiwan/realistic/furniture/altar_table.glb',
	bed_skirt: 'styles/modern/realistic/furniture/cabin/bed_skirt_mid.glb'
};
/** A picture repeating over a surface cannot be drawn by the instance shader: its middle color is used */
const PlainSize = 4;

export interface FurniturePart {
	buffers: ModelSourceBuffers;
	picture: ImageBitmap;
	/** Of the node it hangs on, and where that sits: for what opens (#815) */
	node?: string;
	pivot?: number[];
}

let index: Promise<Record<string, {file: string}>> = null;
let white: Promise<ImageBitmap> = null;
const share = createSharedPictures<ImageBitmap>();

async function readIndex(): Promise<Record<string, {file: string}>> {
	const text = new TextDecoder().decode(await ModelLibrary.loadRemote(`${Shelf}index.json`));
	const categories = JSON.parse(text).categories as Record<string, {items: Record<string, {file: string}>}>;

	return Object.assign({}, ...Object.values(categories).map(c => c.items));
}

function plainPicture(source?: ImageBitmap): Promise<ImageBitmap> {
	const canvas = new OffscreenCanvas(PlainSize, PlainSize);
	const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;

	context.fillStyle = '#fff';
	context.fillRect(0, 0, PlainSize, PlainSize);

	if (source) {
		const small = new OffscreenCanvas(1, 1).getContext('2d') as OffscreenCanvasRenderingContext2D;
		small.drawImage(source, 0, 0, 1, 1);
		context.drawImage(small.canvas, 0, 0, PlainSize, PlainSize);
	}

	return createImageBitmap(canvas);
}

const toSRGB = (v: number): number => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

export default async function loadFurniture(model: string): Promise<FurniturePart[]> {
	white = white ?? plainPicture();

	let path = Elsewhere[model];

	if (!path) {
		// a failed index is asked for again with the next model
		index = index ?? readIndex().catch(e => {
			index = null;
			throw e;
		});

		const item = (await index)[model];

		if (!item) {
			throw new Error(`Not in the furniture index: ${model}`);
		}

		path = Shelf + item.file;
	}

	const geometry = parseGLB(await ModelLibrary.loadRemote(path));
	const color = geometry.color.map(toSRGB);
	const boundingBox = new AABB3D(new Vec3(-2, 0, -2), new Vec3(2, 3, 2));

	return Promise.all(geometry.parts.map(async ({start, count, image, imageURI, node, pivot}: GLBPart) => {
		const indices = geometry.indices.slice(start, start + count);
		let picture = await white;
		let uv = geometry.uv;

		// The picture is in the file, or beside it
		const file = imageURI ? new URL(imageURI, `file:///${path}`).pathname.slice(1) : null;
		const key = image ? `${path}@${image.bytes.byteOffset}` : file;

		if (key) {
			const open = async (): Promise<ImageBitmap> => {
				const blob = image ? new Blob([image.bytes], {type: image.type}) : new Blob([await ModelLibrary.loadRemote(file)]);

				return openPicture(blob, {premultiplyAlpha: 'none'}, Limits[savesMemory ? device : 'computer'].modelPicture);
			};

			if (indices.every(i => uv[i * 2] > -0.01 && uv[i * 2] < 1.01 && uv[i * 2 + 1] > -0.01 && uv[i * 2 + 1] < 1.01)) {
				picture = await share(key, open);
			} else {
				picture = await share(`plain:${key}`, async () => {
					const bitmap = await open();
					const plain = await plainPicture(bitmap);
					bitmap.close();

					return plain;
				});
				uv = new Float32Array(uv.length);
			}
		}

		return {buffers: {position: geometry.position, normal: geometry.normal, uv, color, indices, boundingBox}, picture, node, pivot};
	}));
}
