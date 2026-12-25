import AbstractTexture from "~/lib/renderer/abstract-renderer/AbstractTexture";
import AbstractRenderer from "~/lib/renderer/abstract-renderer/AbstractRenderer";
import ModelPalette from "~/app/objects/models/ModelPalette";
import createTreeTexture from "~/app/render/textures/createTreeTexture";
import createProjectedMeshTexture from "~/app/render/textures/createProjectedMeshTexture";
import createExtrudedMeshTexture from "~/app/render/textures/createExtrudedMeshTexture";
import {RendererTypes} from "~/lib/renderer/RendererTypes";

export default class TexturePool {
	private textures: Map<string, AbstractTexture> = new Map();

	private pictures: Map<ImageBitmap, AbstractTexture> = new Map();

	public constructor(private readonly renderer: AbstractRenderer) {
		this.textures.set('instance', ModelPalette.createTexture(renderer));
		this.textures.set('tree', createTreeTexture(renderer));
		this.textures.set('projectedMesh', createProjectedMeshTexture(renderer));
		this.textures.set('extrudedMesh', createExtrudedMeshTexture(renderer));
	}

	/** The texture of a picture that came at run time, made the first time it is drawn */
	public getPicture(picture: ImageBitmap): AbstractTexture {
		if (!this.pictures.has(picture)) {
			this.pictures.set(picture, this.renderer.createTexture2DArray({
				width: picture.width,
				height: picture.height,
				depth: 1,
				data: [picture],
				minFilter: RendererTypes.MinFilter.LinearMipmapLinear,
				magFilter: RendererTypes.MagFilter.Linear,
				wrap: RendererTypes.TextureWrap.ClampToEdge,
				format: RendererTypes.TextureFormat.RGBA8Unorm,
				mipmaps: true
			}));
		}

		return this.pictures.get(picture);
	}

	public get(name: string): AbstractTexture {
		return this.textures.get(name);
	}
}
