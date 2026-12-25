import * as Lerc from "lerc";
import showTerrainNotice from "~/app/terrain/TerrainNotice";

// Waits before trying a height tile again
const RetryDelays = [500, 2000];

export default class EsriElevationFetcher {
	private static lercLoaded: boolean = false;

	public static async fetch(x: number, y: number, zoom: number): Promise<Float32Array> {
		if (!this.lercLoaded) {
			await Lerc.load({ locateFile: (path, _) => `/misc/${path}` });
			this.lercLoaded = true;
		}

		const nextZoom = zoom + 1;
		const outputSize = 512;
		const output = new Float32Array(outputSize * outputSize);

		const promises = [];

		for (let dx = 0; dx < 2; dx++) {
			for (let dy = 0; dy < 2; dy++) {
				const nextX = x * 2 + dx;
				const nextY = y * 2 + dy;

				const promise = this.loadWithRetry(nextX, nextY, nextZoom).then(pixelBlock => {
					const pixelOffsetX = dx * 256;
					const pixelOffsetY = dy * 256;

					for (let y = pixelOffsetY; y < pixelOffsetY + 256; y++) {
						for (let x = pixelOffsetX; x < pixelOffsetX + 256; x++) {
							const idx = (outputSize * y + x);

							const sourceX = x % 256 + 1;
							const sourceY = y % 256 + 1;

							output[idx] = pixelBlock.pixels[0][sourceY * pixelBlock.width + sourceX];
						}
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

	private static async loadWithRetry(x: number, y: number, zoom: number): Promise<Lerc.LercData> {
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

	private static async loadAndDecodeHeight(x: number, y: number, zoom: number): Promise<Lerc.LercData> {
		const url = `https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer/tile/${zoom}/${y}/${x}`;
		const response = await fetch(url);

		if (response.status !== 200) {
			throw new Error(`HTTP ${response.status}: ${url}`);
		}

		const arrayBuffer = await response.arrayBuffer();

		return Lerc.decode(arrayBuffer);
	}

	private static packHeightIntoRGB(height: number): [number, number, number] {
		const elevation = Math.round((height + 10000) / 0.1);

		const b = elevation % 256;
		const g = Math.floor(elevation / 256) % 256;
		const r = Math.floor(elevation / (256 * 256)) % 256;

		return [r, g, b];
	}
}