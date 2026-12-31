import type {EarthworksMap} from "../../../mapmoor/earthworks";
import type {HeightLoader, HeightLoaderParams, HeightProvider} from "../../../mapmoor/terrain";
import {onMapmoor, whenMapmoor} from "~/lib/mapmoor";

/**
 * The height of the ground at a place. The code is mapmoor's; the game asks from its first frame on, so until that has come
 * this answers as it does while no tile of heights is there
 */
export default class TerrainHeightProvider implements HeightProvider {
	private provider: HeightProvider = null;
	private isFallback: boolean = true;
	/** Both are replaced when the map code comes: do not keep them */
	public heightLoader: HeightLoader = {
		getOrLoadTile: async (x, y, zoom, owner) => {
			await whenMapmoor();
			return this.heightLoader.getOrLoadTile(x, y, zoom, owner);
		},
		update: () => null,
		getTile: () => null,
		getBitmap: () => null
	};
	/** What roads change about the land. Tiles bring it with them */
	public earthworks: EarthworksMap = {
		onChange: () => null,
		isEmpty: true,
		add: noTiles,
		remove: noTiles,
		getBlock: () => null,
		getWall: () => undefined,
		getChange: () => 0
	};

	public constructor(requestZoom: number, bitmapZoom: number, loaderParams: HeightLoaderParams) {
		onMapmoor(mapmoor => {
			const provider = mapmoor.createHeightProvider(requestZoom, bitmapZoom, loaderParams);

			provider.setFallbackState(this.isFallback);
			provider.earthworks.onChange = this.earthworks.onChange;
			({heightLoader: this.heightLoader, earthworks: this.earthworks} = provider);
			this.provider = provider;
		});
	}

	public update(): void {
		this.provider?.update();
	}

	public setFallbackState(value: boolean): void {
		this.isFallback = value;
		this.provider?.setFallbackState(value);
	}

	/** The ground as it is drawn next to the camera, with the roads cut into it. Null where it is not loaded */
	public getHeightGlobalInterpolated(x: number, y: number, applyMercatorScale: boolean): number {
		return this.provider ? this.provider.getHeightGlobalInterpolated(x, y, applyMercatorScale) : this.isFallback ? 0 : null;
	}

	/** The land as the survey has it, without roads */
	public getLandHeight(x: number, y: number, applyMercatorScale: boolean): number {
		return this.provider ? this.provider.getLandHeight(x, y, applyMercatorScale) : this.isFallback ? 0 : null;
	}
}

/** Only the workers make tiles, and they wait for the map code themselves */
function noTiles(): void {
	throw new Error('A tile before the map code');
}
