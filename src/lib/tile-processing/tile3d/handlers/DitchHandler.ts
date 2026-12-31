import getMapmoor from "~/lib/mapmoor";
import {getEarthworks} from "~/lib/tile-processing/tile3d/builders/earthworksCutter";
import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import Tile3DProjectedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import WaterFlow from "~/lib/tile-processing/tile3d/flow";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import toBox from "~/lib/tile-processing/tile3d/toBox";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";

/** In V, where other water has 0 to 1 for how much of a town it is: `waterBank.ts` draws a ditch from here on. The same number: shoreNumbers.test.ts */
export const DitchFlag = 2;

/** What `DitchHandler` made */
export const isDitchGround = (ground: Pick<Tile3DProjectedGeometry, 'textureIdBuffer' | 'uvBuffer'>): boolean =>
	getMapmoor().isDitchGround({ground, materialNumbers: ShoreNumbers});

/** Open concrete ditches (mapmoor#43). mapmoor draws them (src/tile3d/handlers/DitchHandler.ts there) */
export default class DitchHandler implements Handler {
	private mercatorScale: number = 1;

	/** @param flow null where all water stands still */
	public constructor(private readonly ditches: VectorPolyline[], private readonly flow: WaterFlow = null) {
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
		const {createDitches, useEarthworks} = getMapmoor();
		const ground = createDitches({lines: this.ditches, flow: this.flow, scale: this.mercatorScale, materialNumbers: ShoreNumbers});

		return useEarthworks(getEarthworks(), () => ground.getFeatures())
			.map((ground): Tile3DProjectedGeometry => ({...ground, boundingBox: toBox(ground.boundingBox)}));
	}
}
