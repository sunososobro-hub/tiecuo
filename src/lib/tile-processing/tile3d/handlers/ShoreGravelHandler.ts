import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import {toBox} from "~/lib/tile-processing/tile3d/builders/Tile3DProjectedGeometryBuilder";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import getMapmoor from "~/lib/mapmoor";

/** One repeat of the picture of loose stones, and how far its edge crumbles into what lies beside it. Meters */
const Repeat = 2;
const Fringe = 3;

/** Draws what `shoreGravel.ts` laid */
export default class ShoreGravelHandler implements Handler {
	private mercatorScale: number = 1;

	public constructor(private readonly areas: VectorArea[]) {
	}

	public setMercatorScale(scale: number): void {
		this.mercatorScale = scale;
	}

	public getRequestedHeightPositions(): RequestedHeightParams {
		return null;
	}

	public getFeatures(): Tile3DFeature[] {
		const material = 'gravel';

		return this.areas.map(({rings}) => {
			const builder = getMapmoor().createGroundBuilder({
				rings: rings.map(({type, nodes}) => ({
					points: nodes.map(({x, y}) => [x, y]), isHole: type === VectorAreaRingType.Inner
				})),
				materialNumbers: MaterialNumbers,
				zIndex: ZIndexMap.Rock
			});

			builder.addPolygon({height: 0, material, uvScale: Repeat * this.mercatorScale});
			builder.addFringe({width: Fringe * this.mercatorScale, material});

			return toBox(builder.getGeometry());
		});
	}
}
