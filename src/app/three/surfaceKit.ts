import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

/** The shared surface shader (partmoor `surface`) over made-up pictures. Loaded only when a model carries a surface */

/** Pixels of a made-up picture, and how many metres it covers */
const Size = 256;
const Metres = 0.5;

/** Ridges along v, a rougher band and a duller one: directions that are wrong show at a glance */
function makePicture(role: string): {data: Uint8Array; width: number; height: number} {
	const data = new Uint8Array(Size * Size * 4);

	for (let y = 0; y < Size; y++) {
		for (let x = 0; x < Size; x++) {
			const wave = Math.sin(x / Size * Math.PI * 16);
			const band = y % (Size / 4) < Size / 16;
			const slope = Math.cos(x / Size * Math.PI * 16) * 0.6;
			const pixel = role === 'base' ? (band ? [205, 190, 170] : [235 + wave * 20, 235 + wave * 20, 240 + wave * 15]) :
				role === 'normal' ? [128 - slope * 127, 128, 128 + Math.sqrt(1 - slope * slope) * 127] :
					[255, band ? 230 : 90, band ? 30 : 160];

			data.set([...pixel, 255], (y * Size + x) * 4);
		}
	}

	return {data, width: Size, height: Size};
}

let maps: any = null;
let surface: any = null;

export async function loadSurfaceKit(): Promise<void> {
	if (maps) {
		return;
	}

	await import('../../../partmoor/surface.js');

	const {createSurfaces, surfaceNodes} = (globalThis as any).Partmoor;
	const surfaces = createSurfaces(THREE, {
		load: (role: string) => Promise.resolve(makePicture(role)),
		surfaces: {'test-steel': {version: 'synthetic-1', maps: {base: 'base', normal: 'normal', orm: 'orm'}}}
	});
	const got = await surfaces.get('test-steel');

	surface = surfaceNodes(TSL, THREE).surface;
	maps = got?.maps ?? null;
}

/** Puts the surface on a material of models that are placed many times, where their mask says so */
export function addSurface(material: any): any {
	if (!maps) {
		return material;
	}

	const color = material.colorNode.rgb;
	const nodes = surface({
		uv: TSL.attribute('spatialUv', 'vec2'),
		uvScale: 1 / Metres,
		maps,
		mask: TSL.varying(TSL.attribute('surfaceMask', 'float')),
		color,
		tint: color,
		normal: material.normalNode,
		roughness: material.roughnessNode
	});

	material.colorNode = TSL.vec4(nodes.color, 1);
	material.normalNode = nodes.normal;
	material.roughnessNode = nodes.roughness;
	material.metalnessNode = nodes.metalness;
	material.aoNode = nodes.ao;

	return material;
}
