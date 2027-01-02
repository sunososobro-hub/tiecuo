import * as THREE from 'three/webgpu';
import ModelLibrary from "~/app/world/ModelLibrary";
import openPicture from "~/app/world/openPicture";
import {device, Limits} from "~/app/device";
import {savesMemory} from "~/app/three/engineChoice";

// The pictures of the line of the scenery train (#1282) and its stations (#1328), meshmoor `base/textures/railway`. Only fetched once a piece of the
// line that has them is there: without the train nobody asks for them

const Folder = 'base/textures/railway/';
/** Those that lie elsewhere; theirs has how rough it is and nothing else */
const Paving = 'base/textures/paving/';
const isPaving = (name: string): boolean => name === 'terrazzo_tiles';
/** What is seen until the color has come: its middle */
const Plain: Record<string, number[]> = {
	ballast: [110, 104, 96], track_sleepers: [118, 110, 101], track_slab: [140, 137, 131], viaduct_parapet: [150, 147, 140],
	station_wall_tile: [209, 193, 162], station_wall_tile_red: [200, 173, 145], tactile_dots: [205, 160, 38], terrazzo_tiles: [193, 187, 174],
	station_ceiling_wood: [189, 150, 107], station_metal_panel: [166, 171, 172], roof_orange_top: [195, 96, 35], roof_orange_under: [204, 112, 49]
};
const Level = [128, 128, 255];
const Rough = [255, 230, 0];

interface Later {picture: any; load: () => Promise<void>}

/** With a folder in its name, or one of the line. A picture of one color that becomes the one of the file, so that no shader has to be built anew for it */
export function createPicture(name: string, [r, g, b]: number[], isColor: boolean): Later {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 1;
	const pen = canvas.getContext('2d');
	pen.fillStyle = `rgb(${r},${g},${b})`;
	pen.fillRect(0, 0, 1, 1);

	const picture = new THREE.Texture(canvas);
	// rows count from the top of the picture, as in glTF
	picture.flipY = false;
	picture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
	picture.wrapS = THREE.RepeatWrapping;
	// the wall of a viaduct ends at its top
	picture.wrapT = name.startsWith('viaduct_parapet') ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
	picture.anisotropy = 8;
	picture.needsUpdate = true;

	return {picture, load: async (): Promise<void> => {
		const folder = name.includes('/') ? '' : isPaving(name.replace(/_1024_\w+$/, '')) ? Paving : Folder;
		const file = await ModelLibrary.loadRemote(`${folder}${name}.webp`);
		const image = await openPicture(new Blob([file], {type: 'image/webp'}), {
			premultiplyAlpha: 'none', colorSpaceConversion: 'none'
		}, Limits[device].modelPicture);

		picture.dispose();
		picture.image = image;
		picture.needsUpdate = true;
	}};
}

export interface Surface {
	material: any;
	/** Fetches its pictures, the first time only */
	request: () => void;
}

export default function createSurface(name: string, color: string = '#ffffff'): Surface {
	const diffuse = createPicture(`${name}_1024_c`, Plain[name], true);
	const material = new THREE.MeshStandardNodeMaterial({color, roughness: 0.9, side: THREE.DoubleSide, map: diffuse.picture});
	const pictures = [diffuse];

	// a phone with little memory has the color alone
	if (!savesMemory) {
		const normal = createPicture(`${name}_1024_n`, Level, false);
		// how open to the sky, how rough, how much of a metal
		const surface = createPicture(`${name}_1024_${isPaving(name) ? 'r' : 'orm'}`, Rough, false);

		material.normalMap = normal.picture;
		material.normalScale.set(1, -1);
		material.roughness = 1;
		material.roughnessMap = surface.picture;
		material.aoMap = isPaving(name) ? null : surface.picture;
		pictures.push(normal, surface);
	}

	let isAsked = false;

	return {material, request: (): void => {
		if (!isAsked) {
			isAsked = true;
			pictures.forEach(({load}) => load().catch(error => console.error('train surface:', error)));
		}
	}};
}
