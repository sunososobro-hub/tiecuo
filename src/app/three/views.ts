import * as THREE from 'three/webgpu';

/** Who looks at a thing, a bit for each: 1 the picture, 2 the nearest shadow map, 4 and 8 the next ones */
export type Views = number;

/** Every shadow map sees what is on this layer, the picture does not */
export const ShadowLayer = 1;
/** The nearest shadow map has this one for itself, the next one the layer after it */
const FirstMapLayer = 2;
/** Only the picture sees it. Layer 0, where everything is at first, is seen by all */
const PictureLayer = 8;

/** The camera of the picture, once */
export function prepareCamera(camera: any): void {
	camera.layers.enable(PictureLayer);
}

export function prepareShadowCamera(camera: any, map: number): void {
	camera.layers.enable(ShadowLayer);
	camera.layers.enable(FirstMapLayer + map);
}

/** three.js passes over a mesh at once where nobody looks at it: a mesh with nothing to draw costs the processor as much as any other */
export function setViews(mesh: any, views: Views): void {
	mesh.visible = views > 0;
	mesh.layers.mask = (views & 1 ? 1 << PictureLayer : 0) | (views >> 1 << FirstMapLayer);
}

/** Of a shadow map, seen from the sun: its middle, half its side, and the size of a pixel. Meters */
interface Map {
	x: number;
	y: number;
	half: number;
	texel: number;
	/** From the camera to where it ends */
	far: number;
}

/** What the shadow maps cover. Worked out from the camera of this frame, as CSMShadowNode will when it draws them */
export default class ShadowViews {
	public readonly maps: Map[] = [];
	private readonly toLight: any = new THREE.Matrix4();
	private readonly fromCamera: any = new THREE.Matrix4();
	private readonly corner: any = new THREE.Vector3();
	private readonly up: any = new THREE.Vector3(0, 1, 0);

	/** @param shadows the CSMShadowNode, or null @param sun shines from `position` to `target.position` */
	public update(shadows: any, sun: any, camera: any): void {
		this.maps.length = 0;

		if (!shadows) {
			return;
		}

		this.toLight.lookAt(sun.position, sun.target.position, this.up).invert();
		this.fromCamera.multiplyMatrices(this.toLight, camera.matrixWorld);

		shadows.lights.forEach(({shadow}: any, i: number) => {
			const frustum = shadows.mainFrustum && shadows.frustums[i];

			// It has not been drawn yet: everything may be in it
			if (!frustum) {
				this.maps.push({x: 0, y: 0, half: Infinity, texel: 0, far: 0});

				return;
			}

			let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];

			for (const corner of [...frustum.vertices.near, ...frustum.vertices.far]) {
				const {x, y} = this.corner.copy(corner).applyMatrix4(this.fromCamera);

				left = Math.min(left, x);
				right = Math.max(right, x);
				bottom = Math.min(bottom, y);
				top = Math.max(top, y);
			}

			const half = (shadow.camera.right - shadow.camera.left) / 2;

			this.maps.push({x: (left + right) / 2, y: (bottom + top) / 2, half, texel: half * 2 / shadow.mapSize.width, far: Math.abs(frustum.vertices.far[0].z)});
		});
	}

	/** Which shadow maps a ball may throw a shadow into. @param turn radians the camera may have turned until this is asked again */
	public getMaps(x: number, y: number, z: number, radius: number, turn: number = 0): Views {
		const e = this.toLight.elements;

		return this.getMapsNear(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, radius, radius, turn);
	}

	/** The same for a box */
	public getMapsOfBox({min, max}: any): Views {
		const e = this.toLight.elements;
		const middle = this.corner.copy(min).add(max).multiplyScalar(0.5);
		const [width, height, depth] = [(max.x - min.x) / 2, (max.y - min.y) / 2, (max.z - min.z) / 2];

		return this.getMapsNear(
			e[0] * middle.x + e[4] * middle.y + e[8] * middle.z,
			e[1] * middle.x + e[5] * middle.y + e[9] * middle.z,
			Math.abs(e[0]) * width + Math.abs(e[4]) * height + Math.abs(e[8]) * depth,
			Math.abs(e[1]) * width + Math.abs(e[5]) * height + Math.abs(e[9]) * depth,
			0
		);
	}

	private getMapsNear(across: number, along: number, width: number, height: number, turn: number): Views {
		let views = 0;

		for (let i = 0; i < this.maps.length; i++) {
			const map = this.maps[i];
			// a pixel more: they move by whole pixels
			const reach = map.half + map.texel + turn * map.far;

			if (Math.abs(across - map.x) < reach + width && Math.abs(along - map.y) < reach + height) {
				views |= 2 << i;
			}
		}

		return views;
	}
}
