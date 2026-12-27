import AbstractRenderer from "~/lib/renderer/abstract-renderer/AbstractRenderer";
import AbstractTexture2DArray from "~/lib/renderer/abstract-renderer/AbstractTexture2DArray";
import {createLazyTexture2DArray} from "~/app/render/textures/lazyTextures";
import {RendererTypes} from "~/lib/renderer/RendererTypes";

export const ExtrudedLayers: string[] = [
	'roofGeneric1Diffuse', 'roofGeneric1Normal', 'roofCommonMask', 'noGlow',
	'roofGeneric2Diffuse', 'roofGeneric2Normal', 'roofCommonMask', 'noGlow',
	'roofGeneric3Diffuse', 'roofGeneric3Normal', 'roofCommonMask', 'noGlow',
	'roofGeneric4Diffuse', 'roofGeneric4Normal', 'roofCommonMask', 'noGlow',
	'roofTilesDiffuse', 'roofTilesNormal', 'roofTilesMask', 'noGlow',
	'roofMetalDiffuse', 'roofMetalNormal', 'roofMetalMask', 'noGlow',
	'roofConcreteDiffuse', 'roofConcreteNormal', 'roofConcreteMask', 'noGlow',
	'roofThatchDiffuse', 'roofThatchNormal', 'roofThatchMask', 'noGlow',
	'roofEternitDiffuse', 'roofEternitNormal', 'roofEternitMask', 'noGlow',
	'roofGrassDiffuse', 'roofGrassNormal', 'roofGrassMask', 'noGlow',
	'roofGlassDiffuse', 'roofGlassNormal', 'roofGlassMask', 'noGlow',
	'roofTarDiffuse', 'roofTarNormal', 'roofTarMask', 'noGlow',
	'facadeGlassDiffuse', 'facadeGlassNormal', 'facadeGlassMask', 'glassGlow',
	'facadeBrickWallDiffuse', 'facadeBrickWallNormal', 'facadeBrickWallMask', 'noGlow',
	'facadeBrickWindowDiffuse', 'facadeBrickWindowNormal', 'facadeBrickWindowMask', 'window0Glow',
	'facadePlasterWallDiffuse', 'facadePlasterWallNormal', 'facadePlasterWallMask', 'noGlow',
	'facadePlasterWindowDiffuse', 'facadePlasterWindowNormal', 'facadePlasterWindowMask', 'window1Glow',
	'facadeWoodWallDiffuse', 'facadeWoodWallNormal', 'facadeWoodWallMask', 'noGlow',
	'facadeWoodWindowDiffuse', 'facadeWoodWindowNormal', 'facadeWoodWindowMask', 'window0Glow',
	'facadeBlockWallDiffuse', 'facadeBlockWallNormal', 'facadeBlockWallMask', 'window0Glow',
	'facadeBlockWindowDiffuse', 'facadeBlockWindowNormal', 'facadeBlockWindowMask', 'window1Glow',
	'facadeTileWallDiffuse', 'facadeTileWallNormal', 'facadeTileWallMask', 'noGlow',
	'facadeTileWindowDiffuse', 'facadeTileWindowNormal', 'facadeTileWindowMask', 'window1Glow',
	'facadePebbleWallDiffuse', 'facadePebbleWallNormal', 'facadePebbleWallMask', 'noGlow',
	'facadePebbleWindowDiffuse', 'facadePebbleWindowNormal', 'facadePebbleWindowMask', 'window1Glow',
	'facadeStoneWallDiffuse', 'facadeStoneWallNormal', 'facadeStoneWallMask', 'noGlow',
	'facadeStoneWindowDiffuse', 'facadeStoneWindowNormal', 'facadeStoneWindowMask', 'window1Glow'
];

export default function createExtrudedMeshTexture(renderer: AbstractRenderer): AbstractTexture2DArray {
	return createLazyTexture2DArray(renderer, {
		width: 512,
		height: 512,
		depth: 27 * 4,
		anisotropy: 16,
		minFilter: RendererTypes.MinFilter.LinearMipmapLinear,
		magFilter: RendererTypes.MagFilter.Linear,
		wrap: RendererTypes.TextureWrap.Repeat,
		format: RendererTypes.TextureFormat.RGBA8Unorm,
		mipmaps: true,
		flipY: true
	}, ExtrudedLayers, true);
}
