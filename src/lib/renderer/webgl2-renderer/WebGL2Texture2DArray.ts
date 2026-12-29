import WebGL2Renderer from "~/lib/renderer/webgl2-renderer/WebGL2Renderer";
import WebGL2Texture from "~/lib/renderer/webgl2-renderer/WebGL2Texture";
import AbstractTexture2DArray, {
	AbstractTexture2DArrayParams
} from "~/lib/renderer/abstract-renderer/AbstractTexture2DArray";
import WebGL2Constants from "~/lib/renderer/webgl2-renderer/WebGL2Constants";

export default class WebGL2Texture2DArray extends WebGL2Texture implements AbstractTexture2DArray {
	protected textureTypeConstant: number = WebGL2Constants.TEXTURE_2D_ARRAY;
	public depth: number;
	public data: TypedArray[] | HTMLImageElement[] | ImageBitmap[];

	public constructor(renderer: WebGL2Renderer, params: AbstractTexture2DArrayParams) {
		super(renderer, params);

		this.depth = params.depth;
		this.data = params.data ?? [];

		this.updateWrapping();
		this.updateFilters();
		this.updateAnisotropy();
		this.updateBaseAndMaxLevel();

		this.updateFromData();
	}

	public updateFromData(): void {
		this.renderer.bindTexture(this);
		this.updateFlipY();

		if (WebGL2Texture.isImage(this.data[0]) && (this.width === undefined || this.height === undefined)) {
			this.width = this.data[0].width;
			this.height = this.data[0].height;
		}

		this.writeFromBuffer(null);

		if (this.data.length > 0) {
			if (WebGL2Texture.isImage(this.data[0])) {
				for (let i = 0; i < this.data.length; i++) {
					this.writeSliceFromImage(<HTMLImageElement | ImageBitmap>this.data[i], i);
				}
			} else {
				for (let i = 0; i < this.data.length; i++) {
					this.writeSliceFromBuffer(<TypedArray>this.data[i], i);
				}
			}
		}

		this.generateMipmaps();
		this.renderer.unbindTexture();
	}

	private writeFromBuffer(data: TypedArray): void {
		const {format, internalFormat, type} = WebGL2Texture.convertFormatToWebGLConstants(this.format);

		if (this.isImmutable) {
			this.gl.texStorage3D(
				this.textureTypeConstant,
				this.immutableLevels,
				internalFormat,
				this.width,
				this.height,
				this.depth
			)
		} else {
			this.gl.texImage3D(
				this.textureTypeConstant,
				0,
				internalFormat,
				this.width,
				this.height,
				this.depth,
				0,
				format,
				type,
				data
			);
		}
	}

	public updateLayer(layer: number, image: HTMLImageElement | ImageBitmap): void {
		(this.data as (HTMLImageElement | ImageBitmap)[])[layer] = image;

		this.renderer.bindTexture(this);
		this.updateFlipY();
		this.writeSliceFromImage(image, layer);
		this.renderer.unbindTexture();
	}

	private writeSliceFromImage(source: HTMLImageElement | ImageBitmap, slice: number): void {
		const image = this.fitToSize(source);
		const {format, type} = WebGL2Texture.convertFormatToWebGLConstants(this.format);

		this.gl.texSubImage3D(
			this.textureTypeConstant,
			0,
			0,
			0,
			slice,
			this.width,
			this.height,
			1,
			format,
			type,
			image
		);
	}

	/** All layers have the same size, smaller images are stretched */
	private fitToSize(image: HTMLImageElement | ImageBitmap): HTMLImageElement | ImageBitmap | HTMLCanvasElement {
		if (image.width === this.width && image.height === this.height) {
			return image;
		}

		const canvas = document.createElement('canvas');
		canvas.width = this.width;
		canvas.height = this.height;
		canvas.getContext('2d').drawImage(image, 0, 0, this.width, this.height);

		return canvas;
	}

	private writeSliceFromBuffer(data: TypedArray, slice: number): void {
		const {format, type} = WebGL2Texture.convertFormatToWebGLConstants(this.format);

		this.gl.texSubImage3D(
			this.textureTypeConstant,
			0,
			0,
			0,
			slice,
			this.width,
			this.height,
			1,
			format,
			type,
			data
		);
	}

	public copyFromCurrentRenderPass(
		x: number,
		y: number,
		width: number,
		height: number,
	): void {
		this.gl.copyTexSubImage3D(
			this.textureTypeConstant,
			0,
			0,
			0,
			0,
			x,
			y,
			width,
			height
		);
	}
}