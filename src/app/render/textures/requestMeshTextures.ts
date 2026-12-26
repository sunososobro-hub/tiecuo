import ResourceLoader from "~/app/world/ResourceLoader";
import {projectedLayerNames, extrudedLayerNames} from "~/app/render/textures/meshLayers";
import {ProjectedLayers} from "~/app/render/textures/createProjectedMeshTexture";
import {ExtrudedLayers} from "~/app/render/textures/createExtrudedMeshTexture";

// The building, road and ground textures are downloaded when a tile first has something that uses them (#7)

const request = (names: string[]): void => names.forEach(name => ResourceLoader.request(name));

export function requestProjectedTextures(textureIds: Uint8Array): void {
	request(projectedLayerNames(ProjectedLayers, textureIds));
}

export function requestExtrudedTextures(textureIds: Uint8Array): void {
	request(extrudedLayerNames(ExtrudedLayers, textureIds));
}
