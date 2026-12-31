import TileSourceFactory from "~/app/terrain/tile-source/factory/TileSourceFactory";
import type {FetchHeights} from "~/app/terrain/OwnElevationFetcher";
import HeightTileSource from "~/app/terrain/tile-source/HeightTileSource";

export default class HeightTileSourceFactory extends TileSourceFactory<HeightTileSource> {
	public constructor(private readonly fetchHeights: FetchHeights) {
		super();
	}

	public async create(x: number, y: number, zoom: number): Promise<HeightTileSource> {
		const source = new HeightTileSource(x, y, zoom, this.fetchHeights);
		await source.load();

		return source;
	}
}