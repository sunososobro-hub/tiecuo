import AbstractTexture, {AbstractTextureParams} from "~/lib/renderer/abstract-renderer/AbstractTexture";

export interface AbstractTexture2DArrayParams extends AbstractTextureParams {
	data?: TypedArray[] | HTMLImageElement[] | ImageBitmap[];
	depth: number;
}

export default interface AbstractTexture2DArray extends AbstractTexture {
	data: TypedArray[] | HTMLImageElement[] | ImageBitmap[];
	depth: number;
	updateFromData(): void;
	/** Mipmaps are not updated */
	updateLayer(layer: number, image: HTMLImageElement | ImageBitmap): void;
}