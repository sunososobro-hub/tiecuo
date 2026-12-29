import AbstractRenderer from "~/lib/renderer/abstract-renderer/AbstractRenderer";
import AbstractTexture2DArray, {
	AbstractTexture2DArrayParams
} from "~/lib/renderer/abstract-renderer/AbstractTexture2DArray";
import AbstractTexture2D, {AbstractTexture2DParams} from "~/lib/renderer/abstract-renderer/AbstractTexture2D";
import AbstractTextureCube, {AbstractTextureCubeParams} from "~/lib/renderer/abstract-renderer/AbstractTextureCube";
import ResourceLoader from "~/app/world/ResourceLoader";

// Building mipmaps of an array covers all its layers, so layers that arrive together share one update
const MipmapUpdateDelay = 300;

/** A texture array which starts with blurred layers and gets sharp as its images are loaded */
export function createLazyTexture2DArray(
	renderer: AbstractRenderer,
	params: Omit<AbstractTexture2DArrayParams, 'data'>,
	names: string[],
	onDemand: boolean = false
): AbstractTexture2DArray {
	const texture = renderer.createTexture2DArray({
		...params,
		data: names.map(name => ResourceLoader.get(name)) as ImageBitmap[]
	});
	let timer: number = null;

	names.forEach((name, layer) => {
		ResourceLoader.onImageLoad(name, image => {
			texture.updateLayer(layer, image);

			timer ??= window.setTimeout(() => {
				timer = null;
				texture.generateMipmaps();
			}, MipmapUpdateDelay);
		}, onDemand);
	});

	return texture;
}

export function createLazyTexture2D(
	renderer: AbstractRenderer,
	params: Omit<AbstractTexture2DParams, 'data'>,
	name: string
): AbstractTexture2D {
	const texture = renderer.createTexture2D({...params, data: ResourceLoader.get(name)});

	ResourceLoader.onImageLoad(name, image => {
		texture.data = image;
		texture.updateFromData();
	});

	return texture;
}

export function createLazyTextureCube(
	renderer: AbstractRenderer,
	params: Omit<AbstractTextureCubeParams, 'data'>,
	names: string[],
	onDemand: boolean = false
): AbstractTextureCube {
	const texture = renderer.createTextureCube({
		...params,
		data: names.map(name => ResourceLoader.get(name)) as ImageBitmap[]
	});
	let pending = names.length;

	// All sides of a cube must have the same size, so they are replaced together
	names.forEach(name => {
		ResourceLoader.onImageLoad(name, () => {
			if (--pending === 0) {
				texture.data = names.map(sideName => ResourceLoader.get(sideName)) as HTMLImageElement[];
				texture.updateFromData();
			}
		}, onDemand);
	});

	return texture;
}
