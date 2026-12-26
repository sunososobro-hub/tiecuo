import * as THREE from 'three/webgpu';
import {Fn, float, screenSize, screenUV, smoothstep, vec2, vec3, vec4, viewportSharedTexture} from 'three/tsl';
import ControlsSystem from "~/app/systems/ControlsSystem";
import SettingsSystem from "~/app/systems/SettingsSystem";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

/** How strongly the lens bends, how far red and blue part (of the picture), how dark the rim gets */
const Bend = 0.32;
const Fringe = 0.014;
const Shade = 0.93;

/** The picture as a body camera sees it (#401): fisheye, colour fringes and dark corners, over the town and the hands */
function createLens(): any {
	const material = new THREE.NodeMaterial();

	material.depthTest = false;
	material.depthWrite = false;
	material.fragmentNode = Fn(() => {
		// from the middle of the picture, 1 long in the corners whatever the shape of the window
		const half = screenSize.mul(0.5), diagonal = half.length();
		const place = screenUV.sub(0.5).mul(screenSize).div(diagonal).toVar();
		const far = place.dot(place).toVar();
		// The middle grows and the rim is squeezed: straight lines bow outwards, the corners look past the picture.
		// The middle of the two nearer edges stays put, so the hands at the bottom are not cut off
		const near = half.x.min(half.y).div(diagonal);
		const bent = place.mul(far.mul(Bend).add(1).div(near.mul(near).mul(Bend).add(1))).toVar();
		const toPicture = diagonal.div(screenSize);
		const at = bent.mul(toPicture).add(0.5).toVar();
		const apart = bent.mul(far.mul(Fringe)).mul(toPicture).toVar();
		const town = viewportSharedTexture(at);
		const rgb = vec3(viewportSharedTexture(at.add(apart)).r, town.g, viewportSharedTexture(at.sub(apart)).b);
		// nothing is out there: black instead of the edge drawn out
		const outside = at.sub(0.5).abs().sub(0.5).max(vec2(0, 0));
		const inside = smoothstep(float(0), float(0.02), outside.x.max(outside.y)).oneMinus();
		const light = smoothstep(float(0.5), float(1), place.length()).mul(Shade).oneMinus();

		return vec4(rgb.mul(light).mul(inside), 1);
	})();

	return material;
}

/** Only through one's own eyes on foot; the settings can switch it off */
export default function createBodycam(context: ThreeContext): ThreePart {
	const quad = new THREE.QuadMesh(createLens());
	let isWanted = true;

	context.systemManager.getSystem(SettingsSystem).settings.onChange('bodycam', ({statusValue}) => {
		isWanted = statusValue === 'on';
	}, true);

	return {
		draw(): void {
			if (isWanted && context.systemManager.getSystem(ControlsSystem).isFirstPerson) {
				quad.render(context.renderer);
			}
		}
	};
}
