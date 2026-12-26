import * as THREE from 'three/webgpu';
import SlippyMapSystem from "~/app/systems/SlippyMapSystem";
import MathUtils from "~/lib/math/MathUtils";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

/** The flat map, seen from far up: the same picture tiles the old engine draws (SlippyMapPass) */
export default function createFlatMap(context: ThreeContext): ThreePart {
	const scene = new THREE.Scene();
	const meshes: Map<HTMLImageElement, any> = new Map();
	// A square with its corner at the north west: u goes east (z), v goes south (-x)
	const square = new THREE.BufferGeometry();

	square.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, 0, 1, -1, 0, 0, -1, 0, 1]), 3));
	square.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
	square.setIndex([0, 1, 2, 2, 1, 3]);

	const createMesh = (image: HTMLImageElement): any => {
		const picture = new THREE.Texture(image);

		picture.flipY = false;
		picture.colorSpace = THREE.SRGBColorSpace;
		picture.generateMipmaps = false;
		picture.minFilter = THREE.LinearFilter;
		picture.needsUpdate = true;

		const material = new THREE.MeshBasicNodeMaterial({
			map: picture, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, fog: false
		});
		const mesh = new THREE.Mesh(square, material);

		mesh.frustumCulled = false;
		meshes.set(image, mesh);
		scene.add(mesh);

		return mesh;
	};

	return {
		draw(): void {
			const share = context.mapShare;

			if (share === 0) {
				return;
			}

			const system = context.systemManager.getSystem(SlippyMapSystem);
			const tiles = system.getRenderedTiles();
			const height = system.getCurrentWorldHeight();
			const shown = new Set<HTMLImageElement>();

			tiles.forEach((tile, i) => {
				const mesh = meshes.get(tile.image) ?? createMesh(tile.image);
				const corner = MathUtils.tile2meters(tile.x, tile.y, tile.zoom);

				mesh.position.set(corner.x - context.pivot.x, height, corner.y - context.pivot.y);
				mesh.scale.setScalar(MathUtils.getTileSizeInMeters(tile.zoom));
				mesh.material.opacity = share;
				mesh.renderOrder = i;
				shown.add(tile.image);
			});

			for (const [image, mesh] of meshes) {
				if (!shown.has(image)) {
					scene.remove(mesh);
					mesh.material.map.dispose();
					mesh.material.dispose();
					meshes.delete(image);
				}
			}

			const {renderer} = context;
			const {toneMapping} = renderer;

			// The map's own colors. While the town is still behind it, the town keeps its tones
			if (share === 1) {
				renderer.toneMapping = THREE.NoToneMapping;
			}

			renderer.render(scene, context.camera);
			renderer.toneMapping = toneMapping;
		}
	};
}
