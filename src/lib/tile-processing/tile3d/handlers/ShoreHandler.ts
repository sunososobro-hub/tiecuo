import getMapmoor from "~/lib/mapmoor";
import {getEarthworks} from "~/lib/tile-processing/tile3d/builders/earthworksCutter";
import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import Tile3DProjectedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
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

	public setRoadGraph(): void {
	}

	public setMercatorScale(scale: number): void {
		this.mercatorScale = scale;
	}

	public getRequestedHeightPositions(): RequestedHeightParams {
		return null;
	}

	public getFeatures(): Tile3DFeature[] {
		const {createShoreGround, useEarthworks} = getMapmoor();
		const ground = createShoreGround({map: this.collection, flow: this.flow, scale: this.mercatorScale, materialNumbers: ShoreNumbers});

		return useEarthworks(getEarthworks(), () => ground.getFeatures())
			.map((ground): Tile3DProjectedGeometry => ({...ground, boundingBox: toBox(ground.boundingBox)}));
	}
}
