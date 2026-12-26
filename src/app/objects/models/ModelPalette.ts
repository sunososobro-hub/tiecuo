import AbstractRenderer from "~/lib/renderer/abstract-renderer/AbstractRenderer";
import AbstractTexture2DArray from "~/lib/renderer/abstract-renderer/AbstractTexture2DArray";
import {RendererTypes} from "~/lib/renderer/RendererTypes";

const Size = 64;
// Colors closer than this share a texel
const QuantizationStep = 4;

export const linearToSRGB = (x: number): number => x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;

/** One small texture with all the colors used by models. Every vertex points at the texel of its color */
export default new class ModelPalette {
	private readonly pixels: Uint8Array = new Uint8Array(Size * Size * 4);
	private readonly texels: Map<number, number> = new Map();
	/** Goes up with every new color */
	public version: number = 0;
	private texture: AbstractTexture2DArray = null;

	public createTexture(renderer: AbstractRenderer): AbstractTexture2DArray {
		this.texture = renderer.createTexture2DArray({
			width: Size,
			height: Size,
			depth: 1,
			data: [this.pixels],
			minFilter: RendererTypes.MinFilter.Nearest,
			magFilter: RendererTypes.MagFilter.Nearest,
			wrap: RendererTypes.TextureWrap.ClampToEdge,
			format: RendererTypes.TextureFormat.RGBA8Unorm,
			mipmaps: false
		});

		return this.texture;
	}

	public get image(): {data: Uint8Array; size: number} {
		return {data: this.pixels, size: Size};
	}

	public getUVs(linearColors: Float32Array): Float32Array {
		const vertexCount = linearColors.length / 3;
		const uvs = new Float32Array(vertexCount * 2);

		for (let i = 0; i < vertexCount; i++) {
			const rgb = [0, 1, 2].map(k => {
				const value = linearToSRGB(Math.min(1, Math.max(0, linearColors[i * 3 + k]))) * 255;
				return Math.min(255, Math.round(value / QuantizationStep) * QuantizationStep);
			});
			const texel = this.getTexel(rgb);

			uvs[i * 2] = (texel % Size + 0.5) / Size;
			uvs[i * 2 + 1] = (Math.floor(texel / Size) + 0.5) / Size;
		}

		this.texture?.updateFromData();

		return uvs;
	}

	private getTexel(rgb: number[]): number {
		const key = rgb[0] << 16 | rgb[1] << 8 | rgb[2];

		if (!this.texels.has(key)) {
			if (this.texels.size >= Size * Size) {
				console.warn('Model palette is full');
				return 0;
			}

			const texel = this.texels.size;
			this.texels.set(key, texel);
			this.pixels.set([...rgb, 255], texel * 4);
			++this.version;
		}

		return this.texels.get(key);
	}
};
