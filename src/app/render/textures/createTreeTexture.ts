import AbstractRenderer from "~/lib/renderer/abstract-renderer/AbstractRenderer";
import AbstractTexture2DArray from "~/lib/renderer/abstract-renderer/AbstractTexture2DArray";
import {createLazyTexture2DArray} from "~/app/render/textures/lazyTextures";
import {RendererTypes} from "~/lib/renderer/RendererTypes";

export const TreePictures: string[] = [
	'treeTallDiffuse', 'treeTallNormal',
	'treeCedarDiffuse', 'treeCedarNormal',
	'treeWideDiffuse', 'treeWideNormal',
	'treeBanyanDiffuse', 'treeBanyanNormal'
];

export default function createTreeTexture(renderer: AbstractRenderer): AbstractTexture2DArray {
	return createLazyTexture2DArray(renderer, {
		width: 512,
		height: 512,
		depth: 4 * 2,
		anisotropy: 16,
		minFilter: RendererTypes.MinFilter.LinearMipmapLinear,
		magFilter: RendererTypes.MagFilter.Linear,
		wrap: RendererTypes.TextureWrap.Repeat,
		format: RendererTypes.TextureFormat.RGBA8Unorm,
		mipmaps: true
	}, TreePictures);
}
