import showTerrainNotice from "~/app/terrain/TerrainNotice";

// Terrain Tiles (Mapzen) from the AWS open data bucket: no account or key, sources listed in
// https://github.com/tilezen/joerd/blob/master/docs/attribution.md (SRTM and ETOPO1 around Taiwan).
const Endpoint = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

// Waits before trying a height tile again
const RetryDelays = [500, 2000];
// A request that never answers would hold one of the loader's places for good, and no ground comes after it (#631)
const Timeout = 15000;

// Metres from the RGBA pixels of a Terrarium tile. The sea floor is in the data too; the sea is drawn at 0.
export function decodeTerrarium(pixels: Uint8ClampedArray): Float32Array {
	const heights = new Float32Array(pixels.length / 4);

	for (let i = 0; i < heights.length; i++) {
		const height = pixels[i * 4] * 256 + pixels[i * 4 + 1] + pixels[i * 4 + 2] / 256 - 32768;
		heights[i] = Math.max(0, height);
	}

	return heights;
}

export default class TerrariumElevationFetcher {
	public static async fetch(x: number, y: number, zoom: number): Promise<Float32Array> {
		const nextZoom = zoom + 1;
		const outputSize = 512;
		const output = new Float32Array(outputSize * outputSize);

		const promises = [];

		for (let dx = 0; dx < 2; dx++) {
			for (let dy = 0; dy < 2; dy++) {
				const nextX = x * 2 + dx;
				const nextY = y * 2 + dy;

				const promise = this.loadWithRetry(nextX, nextY, nextZoom).then(heights => {
					const pixelOffsetX = dx * 256;
					const pixelOffsetY = dy * 256;

					for (let y = 0; y < 256; y++) {
						output.set(heights.subarray(y * 256, (y + 1) * 256), outputSize * (pixelOffsetY + y) + pixelOffsetX);
					}
				}).catch(error => {
					console.error(error);
					showTerrainNotice(`地形高度抓不到，有些地方先畫成平的（${error.message}）`);
				});

				promises.push(promise);
			}
		}

		await Promise.allSettled(promises);

		return output;
	}

	private static async loadWithRetry(x: number, y: number, zoom: number): Promise<Float32Array> {
		for (const delay of RetryDelays) {
			try {
				return await this.loadAndDecodeHeight(x, y, zoom);
			} catch (error) {
				console.warn(error);
				await new Promise(resolve => setTimeout(resolve, delay));
			}
		}

		return this.loadAndDecodeHeight(x, y, zoom);
	}

	private static async loadAndDecodeHeight(x: number, y: number, zoom: number): Promise<Float32Array> {
		const url = `${Endpoint}/${zoom}/${x}/${y}.png`;
		const abort = new AbortController();
		const timer = setTimeout(() => abort.abort(), Timeout);
		let blob: Blob;

		try {
			const response = await fetch(url, {signal: abort.signal});

			if (response.status !== 200) {
				throw new Error(`HTTP ${response.status}: ${url}`);
			}

			blob = await response.blob();
		} finally {
			clearTimeout(timer);
		}

		const image = await createImageBitmap(blob, {colorSpaceConversion: 'none'});
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 256;

		const context = canvas.getContext('2d', {willReadFrequently: true});
		context.drawImage(image, 0, 0);
		image.close();

		return decodeTerrarium(context.getImageData(0, 0, 256, 256).data);
	}
}
