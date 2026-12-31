import type {BuildingPiece} from "../../../../../mapmoor/buildings";
import type {TileFeature, TilePart} from "../../../../../mapmoor/roads";
import {toBox} from "~/lib/tile-processing/tile3d/builders/Tile3DProjectedGeometryBuilder";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";

/** A part of a tile that mapmoor makes, among the handlers of the game */
export default class PartHandler implements Handler {
	public constructor(private readonly part: TilePart<TileFeature | BuildingPiece>) {
	}

	/** It was told when it was made */
	public setMercatorScale(): void {
	}

	public getRequestedHeightPositions(): RequestedHeightParams {
		return this.part.getRequestedHeightPositions();
	}

	public getFeatures(): Tile3DFeature[] {
		return this.part.getFeatures().map(feature => 'boundingBox' in feature ? toBox(feature) : feature);
	}
}
