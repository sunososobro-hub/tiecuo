import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import Tile3DProjectedGeometryBuilder from "~/lib/tile-processing/tile3d/builders/Tile3DProjectedGeometryBuilder";
import Tile3DMultipolygon from "~/lib/tile-processing/tile3d/builders/Tile3DMultipolygon";
import Tile3DRing, {Tile3DRingType} from "~/lib/tile-processing/tile3d/builders/Tile3DRing";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import Vec2 from "~/lib/math/Vec2";

/** One repeat of the picture of loose stones, and how far its edge crumbles into what lies beside it. Meters */
const Repeat = 2;
const Fringe = 3;

/** Draws what `shoreGravel.ts` laid */
export default class ShoreGravelHandler implements Handler {
	private mercatorScale: number = 1;

	public constructor(private readonly areas: VectorArea[]) {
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
		const textureId = ProjectedTextures.Gravel;

		return this.areas.map(({rings}) => {
			const multipolygon = new Tile3DMultipolygon();

			for (const {type, nodes} of rings) {
				multipolygon.addRing(new Tile3DRing(
					type === VectorAreaRingType.Inner ? Tile3DRingType.Inner : Tile3DRingType.Outer,
					nodes.map(({x, y}) => new Vec2(x, y))
				));
			}

			const builder = new Tile3DProjectedGeometryBuilder(multipolygon);

			builder.setZIndex(ZIndexMap.Rock);
			builder.addPolygon({height: 0, textureId, uvScale: Repeat * this.mercatorScale});
			builder.addFringe({width: Fringe * this.mercatorScale, textureId});

			return builder.getGeometry();
		});
	}
}
