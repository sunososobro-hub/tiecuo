import Vec2 from "~/lib/math/Vec2";
import MathUtils from "~/lib/math/MathUtils";
import TileSource from "./tile-source/TileSource";
import TileSourceFactory from "~/app/terrain/tile-source/factory/TileSourceFactory";

export default class TileAreaLoader<T extends TileSource<any>> {
	public readonly zoom: number;
	public readonly bufferSize: number;
	public readonly maxStoredTiles: number;
	public readonly viewportSize: number;
	public readonly maxConcurrentRequests: number;
	private readonly tiles: Map<string, T> = new Map();
	private readonly sourceFactory: TileSourceFactory<T>;
	private tileLoadingCount: number = 0;

	public constructor(
		{
			sourceFactory,
			zoom,
			maxStoredTiles,
			viewportSize,
			bufferSize,
			maxConcurrentRequests
		}: {
			sourceFactory: TileSourceFactory<T>;
			zoom: number;
			maxStoredTiles: number;
			viewportSize: number;
			bufferSize: number;
			maxConcurrentRequests: number;
		}
	) {
		this.sourceFactory = sourceFactory;
		this.zoom = zoom;
		this.bufferSize = bufferSize;
		this.maxStoredTiles = maxStoredTiles;
		this.viewportSize = viewportSize;
		this.maxConcurrentRequests = maxConcurrentRequests;
	}

	private getTile(x: number, y: number): T {
		return this.tiles.get(`${x},${y}`);
	}

	public getLoadedTile(x: number, y: number): T {
		return this.getTile(x, y);
	}

	/** Goes up with every tile that arrives */
	public loadedCount: number = 0;

	private setTile(x: number, y: number, tile: T): void {
		this.tiles.set(`${x},${y}`, tile);
	}

	public update(viewportCenter: Vec2): void {
		for (const tile of this.tiles.values()) {
			tile.markUnused();
		}

		const center = MathUtils.meters2tile(viewportCenter.x, viewportCenter.y, this.zoom);
		const min = Vec2.addScalar(center, -Math.floor(this.viewportSize / 2));
		min.x = Math.round(min.x);
		min.y = Math.round(min.y);

		const queue: {x: number; y: number; priority: number}[] = [];

		for (let x = -this.bufferSize; x < this.viewportSize + this.bufferSize; x++) {
			for (let y = -this.bufferSize; y < this.viewportSize + this.bufferSize; y++) {
				const tileX = x + min.x;
				const tileY = y + min.y;

				if (!this.getTile(tileX, tileY)) {
					const dstToCenter = Vec2.getLength(new Vec2(x - this.viewportSize / 2, y - this.viewportSize / 2));

					queue.push({
						x: tileX,
						y: tileY,
						priority: dstToCenter
					});

					continue;
				}

				const tile = this.getTile(tileX, tileY);
				tile.markUsed();
			}
		}

		queue.sort((a, b) => a.priority - b.priority);

		while (this.tileLoadingCount < this.maxConcurrentRequests && queue.length > 0) {
			const item = queue.shift();
			this.loadTile(item.x, item.y);
		}
	}

	private async loadTile(x: number, y: number): Promise<void> {
		this.tileLoadingCount++;
		const tile = await this.sourceFactory.create(x, y, this.zoom);
		this.tileLoadingCount--;

		this.setTile(x, y, tile);
		++this.loadedCount;
		tile.markUsed();

		if (this.tiles.size > this.maxStoredTiles) {
			this.tryDeleteLeastUsedTexture();
		}
	}

	private tryDeleteLeastUsedTexture(): void {
		let leastUsedKey: string = null;
		let leastUsedTime: number = Infinity;

		for (const [key, cached] of this.tiles.entries()) {
			if (!cached.isCurrentlyUsed && cached.lastUsedTimestamp < leastUsedTime) {
				leastUsedKey = key;
				leastUsedTime = cached.lastUsedTimestamp;
			}
		}

		if (leastUsedKey) {
			const cached = this.tiles.get(leastUsedKey);
			cached.delete();
			this.tiles.delete(leastUsedKey);
		}
	}
}