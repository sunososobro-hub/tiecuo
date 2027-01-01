import * as THREE from 'three/webgpu';
import ControlsSystem from "~/app/systems/ControlsSystem";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {getFlashlightBeam} from "~/lib/game/flashlightBeam";
import {isIslandShown} from "~/lib/scenery/island";
import {isUnderSea} from "~/lib/scenery/seaLift";
import {Tuning} from "~/lib/game/tuning";

/** Meters the beam reaches */
const Reach = 45;
/** Half the angle of the cone, radians */
const Angle = 0.5;

/** The power is cut: whoever is out after dark carries a flashlight, without a button for it (#584) */
export default function createFlashlight(context: ThreeContext): ThreePart {
	// Always in the scene, dark by day: another number of lights would rebuild shaders
	const light = new THREE.SpotLight(0xfff1dc, 0, Reach, Angle, 0.6, 1);
	const ahead = new THREE.Vector3();

	context.scene.add(light, light.target);

	return {
		update(): void {
			const up = -context.systemManager.getSystem(MapTimeSystem).sunDirection.y;
			// Comes on as the sun goes down; not over the flat map
			const night = THREE.MathUtils.clamp(-up / 0.07, 0, 1) * (1 - context.mapShare);

			// only the island's sea can be swum into
			const beam = getFlashlightBeam(Tuning.light.flashlightPower, isIslandShown() && isUnderSea(context.camera.position.y));

			const controls = context.systemManager.getSystem(ControlsSystem);
			// in a seat nobody holds one: it would only light up the window before it (#1327)
			const lamp = controls.ride?.seat?.lamp();

			light.intensity = lamp === 0 ? 0 : night * beam.power;
			context.camera.getWorldDirection(ahead);
			// Held by the person, not by a camera that follows from behind: that one would light their back white
			light.position.copy(context.camera.position).addScaledVector(ahead, lamp ?? controls.cameraDistance + beam.ahead);
			light.target.position.copy(light.position).add(ahead);
		}
	};
}
