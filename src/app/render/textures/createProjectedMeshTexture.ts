import AbstractRenderer from "~/lib/renderer/abstract-renderer/AbstractRenderer";
import AbstractTexture2DArray from "~/lib/renderer/abstract-renderer/AbstractTexture2DArray";
import {createLazyTexture2DArray} from "~/app/render/textures/lazyTextures";
import {RendererTypes} from "~/lib/renderer/RendererTypes";

export const ProjectedLayers: string[] = [
	'pavementDiffuse', 'pavementNormal', 'pavementMask',
	'asphaltDiffuse', 'asphaltNormal', 'commonMask',
	'cobblestoneDiffuse', 'cobblestoneNormal', 'commonMask',
	'footballPitchDiffuse', 'commonNormal', 'commonMask',
	'basketballPitchDiffuse', 'basketballPitchNormal', 'commonMask',
	'tennisPitchDiffuse', 'commonNormal', 'commonMask',
	'manicuredGrassDiffuse', 'commonNormal', 'commonMask',
	'cyclewayDiffuse', 'commonNormal', 'commonMask',
	'railwayDiffuse', 'railwayNormal', 'railwayMask',
	'rockDiffuse', 'rockNormal', 'rockMask',
	'sandDiffuse', 'sandNormal', 'sandMask',
	'hedgeDiffuse', 'hedgeNormal', 'hedgeMask',
	'woodFenceDiffuse', 'woodFenceNormal', 'woodFenceMask',
	'concreteFenceDiffuse', 'concreteFenceNormal', 'concreteFenceMask',
	'asphaltRoadDiffuse', 'asphaltNormal', 'commonMask',
	'asphaltUnmarkedRoadDiffuse', 'asphaltNormal', 'commonMask',
	'concreteRoadDiffuse', 'asphaltNormal', 'commonMask',
	'concreteUnmarkedRoadDiffuse', 'asphaltNormal', 'commonMask',
	'concreteIntersectionDiffuse', 'commonNormal', 'commonMask',
	'woodRoadDiffuse', 'woodRoadNormal', 'woodRoadMask',
	'helipadDiffuse', 'helipadNormal', 'commonMask',
	'gardenDiffuse', 'gardenNormal', 'commonMask',
	'soilDiffuse', 'soilNormal', 'soilMask',
	'grassDiffuse', 'grassNormal', 'commonMask',
	'forestFloorDiffuse', 'forestFloorNormal', 'forestFloorMask',
	'chainLinkFenceDiffuse', 'chainLinkFenceNormal', 'chainLinkFenceMask',
	'metalFenceDiffuse', 'metalFenceNormal', 'metalFenceMask',
	'stoneWallDiffuse', 'stoneWallNormal', 'stoneWallMask',
	'concreteWallDiffuse', 'concreteWallNormal', 'concreteWallMask',
	'farmland0Diffuse', 'farmland0Normal', 'farmlandMask',
	'farmland1Diffuse', 'farmland1Normal', 'farmlandMask',
	'farmland2Diffuse', 'farmland2Normal', 'farmlandMask',
	'gravelDiffuse', 'gravelNormal', 'gravelMask',
	'dirtRoadDiffuse', 'dirtRoadNormal', 'dirtRoadMask',
	'sandRoadDiffuse', 'sandRoadNormal', 'sandRoadMask',
	'railwayTopDiffuse', 'railwayNormal', 'railwayMask',
	'railDiffuse', 'railwayNormal', 'railwayMask',
	'pitchGenericDiffuse', 'pitchGenericNormal', 'commonMask',
	'concreteDiffuse', 'concreteNormal', 'concreteMask',
	'drainGrateDiffuse', 'commonNormal', 'commonMask',
	'manholeDiffuse', 'commonNormal', 'commonMask'
];

export default function createProjectedMeshTexture(renderer: AbstractRenderer): AbstractTexture2DArray {
	return createLazyTexture2DArray(renderer, {
		width: 512,
		height: 512,
		depth: 41 * 3,
		anisotropy: 16,
		minFilter: RendererTypes.MinFilter.LinearMipmapLinear,
		magFilter: RendererTypes.MagFilter.Linear,
		wrap: RendererTypes.TextureWrap.Repeat,
		format: RendererTypes.TextureFormat.RGBA8Unorm,
		mipmaps: true,
		flipY: true
	}, ProjectedLayers, true);
}
