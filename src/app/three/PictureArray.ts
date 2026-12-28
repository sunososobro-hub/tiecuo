import * as THREE from 'three/webgpu';
import {savesMemory} from "~/app/three/engineChoice";
import ResourceLoader from "~/app/world/ResourceLoader";
import {readPicture} from "~/app/world/pictureHelper";
import getLayerTable from "~/app/three/layerTable";

/** WebGL makes the small copies of all layers again when one changes: then several arrive together. Milliseconds */
const SendEvery = 250;
/** Among the other work of a frame: after the tiles around the camera, before those far away */
const Order = 400;

/** Pictures of one size as the layers of one texture. They start blurred and get sharp as the files arrive */
export default class PictureArray {
	public readonly texture: any;
	/** For every texture id: the layers of its pictures */
	public readonly table: number[][];
	private isChanged: boolean = false;
	private sentAt: number = 0;
	private readonly context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

	public constructor(
		names: string[],
		perTexture: number,
		private readonly size: number,
		anisotropy: number,
		private readonly isFlipped: boolean,
		/** Reading a picture back takes milliseconds, so they are spread out */
		work: PartmoorBudget,
		/** Wait for a tile that uses the picture, see `requestMeshTextures` */
		onDemand: boolean = false
	) {
		const {layers, table} = getLayerTable(names, perTexture);
		const canvas = document.createElement('canvas');

		canvas.width = canvas.height = size;
		this.context = canvas.getContext('2d', {willReadFrequently: true});
		this.table = table;

		this.texture = new THREE.DataArrayTexture(new Uint8Array(size * size * 4 * layers.length), size, size, layers.length);
		this.texture.format = THREE.RGBAFormat;
		this.texture.type = THREE.UnsignedByteType;
		// Colors, normals and masks share the texture: the shader turns colors into linear ones
		this.texture.colorSpace = THREE.NoColorSpace;
		this.texture.minFilter = THREE.LinearMipmapLinearFilter;
		this.texture.magFilter = THREE.LinearFilter;
		this.texture.wrapS = this.texture.wrapT = THREE.RepeatWrapping;
		this.texture.anisotropy = anisotropy;
		this.texture.generateMipmaps = true;

		layers.forEach((name, layer) => {
			this.write(layer, this.read(ResourceLoader.get(name)));
			ResourceLoader.onImageLoad(name, async image => {
				const pixels = await readPicture(image.src, size, isFlipped);

				work.add(() => this.change(layer, pixels ?? this.read(image)), {order: Order});
			}, onDemand);
		});

		this.texture.needsUpdate = true;
	}

	/** @param isWebGL sends the changes less often. So does a phone: WebGPU sends all layers for each, thirty megabytes that wait in memory */
	public update(now: number, isWebGL: boolean): void {
		if (this.isChanged && (!(isWebGL || savesMemory) || now - this.sentAt > SendEvery)) {
			this.isChanged = false;
			this.sentAt = now;
			this.texture.needsUpdate = true;
		}
	}

	private change(layer: number, pixels: Uint8ClampedArray): void {
		this.write(layer, pixels);
		this.texture.addLayerUpdate(layer);
		this.isChanged = true;
	}

	private write(layer: number, pixels: Uint8ClampedArray): void {
		this.texture.image.data.set(pixels, layer * this.size * this.size * 4);
	}

	/** Slow with a big picture: `readPicture` does the same beside the game */
	private read(image: CanvasImageSource): Uint8ClampedArray {
		const {context, size} = this;

		context.setTransform(1, 0, 0, this.isFlipped ? -1 : 1, 0, this.isFlipped ? size : 0);
		context.clearRect(0, 0, size, size);
		context.drawImage(image, 0, 0, size, size);

		return context.getImageData(0, 0, size, size).data;
	}
}
