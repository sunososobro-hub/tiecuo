import TileSource from "./TileSource";
import type {HeightLoader, HeightLoaderTile} from "../../../../mapmoor/terrain";
import type {FetchHeights} from "~/app/terrain/OwnElevationFetcher";

export default class HeightTileSource extends TileSource<Float32Array> {
	private heightLoaderTile: HeightLoaderTile = null;

	/** @param fetchHeights for `load`; not needed for what is taken from the height loader */
	public constructor(x: number, y: number, zoom: number, private readonly fetchHeights: FetchHeights = null) {
		super(x, y, zoom);
	}

	/** Keeps the tile of the height loader there; the heights are read from that */
	public async loadFromHeightLoader(heightLoader: HeightLoader): Promise<void> {
		const tile = await heightLoader.getOrLoadTile(this.x, this.y, this.zoom, this);

		if (this.deleted) {
			tile.tracker.release(this);
			return;
		}

		this.heightLoaderTile = tile;
	}

	public async load(): Promise<void> {
		const source = await this.fetchHeights(this.x, this.y, this.zoom);

		if (this.deleted) {
			return;
		}

		this.data = source;
	}

	public delete(): void {
		this.deleted = true;

		if (this.heightLoaderTile) {
			this.heightLoaderTile.tracker.release(this);
		}
	}
}