import '../../../partmoor/sky/rain.js';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import ControlsSystem from "~/app/systems/ControlsSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import {isPhone} from "~/app/three/engineChoice";
import weather from "~/app/world/weather/Weather";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

// The drops (#1298): partmoor's `rain` around the camera, one draw call. How much falls and which way comes from `weather`.
// What a wet road looks like is in materials.ts (`wetness`)

/** In the box of 30 x 16 x 30 metres around the camera at the heaviest rain: lines in one go, and partmoor's own 1400 are hardly seen in front of a street */
const Drops = {computer: 12000, phone: 6000};
const Alpha = 0.45;
/** The drops take the light of the sky, times this, and are never darker than that: at night the sky is nearly black */
const Brightness = 1.15;
const Darkest = [0.05, 0.056, 0.07];
/** Metres above the ground: all of it up to the first, none from the second on, as the mist */
const FadeFrom = 120;
const FadeTo = 500;
/** Whether there is a roof above the camera is asked this often, seconds */
const RoofEvery = 0.15;

export default function createRain(context: ThreeContext): ThreePart {
	let rain: PartmoorRain = null;
	let isReady = false;
	let isUnderRoof = false;
	let roofWait = 0;

	/** Shut in a car, under a roof or under water */
	const isInside = (deltaTime: number): boolean => {
		const controls = context.systemManager.getSystem(ControlsSystem);
		const {x, y, z} = context.systemManager.getSystem(SceneSystem).objects.camera.position;

		if (controls.isInCar && !controls.isThirdPerson || controls.isSwimming && y < 0) {
			return true;
		}

		roofWait -= deltaTime;

		if (roofWait <= 0) {
			const roof = controls.collision?.getRoofHeight(x, z) ?? null;

			roofWait = RoofEvery;
			isUnderRoof = roof !== null && roof > y;
		}

		return isUnderRoof;
	};

	return {
		update(deltaTime: number): void {
			const {rain: falling, wind} = weather.state;

			if (falling === 0) {
				if (rain) {
					rain.object.visible = false;
				}

				return;
			}

			// in a dry game nothing is made, and no shader is built
			if (!rain) {
				rain = Partmoor.createRain(THREE, {TSL, drops: isPhone() ? Drops.phone : Drops.computer, alpha: Alpha});
				rain.object.name = 'rain';
				rain.update(0, context.camera, {});
				context.warmup.prepare(rain.object).then(() => {
					context.scene.add(rain.object);
					isReady = true;
				});
			}

			if (!isReady) {
				return;
			}

			const {x, z} = context.systemManager.getSystem(SceneSystem).objects.camera.position;
			const ground = context.heights.isKnown(x, z) ? context.heights.getHeightAt(x, z) : 0;
			const share = (1 - THREE.MathUtils.smoothstep(context.camera.position.y - ground, FadeFrom, FadeTo)) * (1 - context.mapShare);
			const {r, g, b} = context.sky.horizon.value;

			rain.uniforms.uColor.value.setRGB(...[r, g, b].map((part, i) => Math.max(part * Brightness, Darkest[i])));
			rain.update(deltaTime, context.camera, {amount: falling * share, wind, inside: isInside(deltaTime)});
		}
	};
}
