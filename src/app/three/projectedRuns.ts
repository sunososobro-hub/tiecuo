import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

/** What a triangle on the ground is drawn with */
export enum GroundKind {
	Surface,
	Road,
	Water,
	Paint
}

export interface GroundRun {
	kind: GroundKind;
	start: number;
	count: number;
}

/** Added to the texture of an area in its ragged fringe, see `Tile3DProjectedGeometryBuilder.addFringe` */
export const FringeFlag = 128;

const Roads: number[] = [
	ProjectedTextures.Asphalt, ProjectedTextures.AsphaltRoad, ProjectedTextures.AsphaltUnmarkedRoad,
	ProjectedTextures.ConcreteRoad, ProjectedTextures.ConcreteUnmarkedRoad,
	ProjectedTextures.Asphalt + FringeFlag
];

/** Lies on another piece of the ground */
export const Paints: number[] = [ProjectedTextures.RoadPaint, ProjectedTextures.RedPaint, ProjectedTextures.YellowPaint];

export function getGroundKind(textureId: number): GroundKind {
	if (Roads.includes(textureId)) {
		return GroundKind.Road;
	}

	if (textureId === ProjectedTextures.Water || textureId === ProjectedTextures.Shore) {
		return GroundKind.Water;
	}

	return Paints.includes(textureId) ? GroundKind.Paint : GroundKind.Surface;
}

/**
 * Areas, roads and paint lie in one plane, and what comes later in the buffer covers what came before.
 * So a tile is cut into runs of vertices with one material each, drawn in this order.
 */
export function getGroundRuns(textureIds: Uint8Array): GroundRun[] {
	const runs: GroundRun[] = [];

	for (let i = 0; i < textureIds.length; i += 3) {
		const kind = getGroundKind(textureIds[i]);
		const last = runs[runs.length - 1];

		if (last?.kind === kind) {
			last.count += 3;
		} else {
			runs.push({kind, start: i, count: 3});
		}
	}

	return runs;
}
