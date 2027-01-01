import getMapmoor from "~/lib/mapmoor";
import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import WaterFlow from "~/lib/tile-processing/tile3d/flow";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import toBox from "~/lib/tile-processing/tile3d/toBox";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";

/** Streams, and the edge of all water on the tile with its bank. mapmoor draws them (src/tile3d/handlers/ShoreHandler.ts there) */
export default class ShoreHandler implements Handler {
	private mercatorScale: number = 1;

	/** @param flow null where all water stands still */
	public constructor(private readonly collection: VectorFeatureCollection, private readonly flow: WaterFlow = null) {
	}

	public setMercatorScale(scale: number): void {
		this.mercatorScale = scale;
	}

	public getRequestedHeightPositions(): RequestedHeightParams {
		return null;
	}

	public getFeatures(): Tile3DFeature[] {
		const ground = getMapmoor().createShoreGround({map: this.collection, flow: this.flow, scale: this.mercatorScale, materialNumbers: ShoreNumbers});

		return ground.getFeatures().map(toBox);
	}
}
