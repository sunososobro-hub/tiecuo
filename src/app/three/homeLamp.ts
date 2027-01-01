import * as THREE from 'three/webgpu';
import {StreetPower} from "~/app/three/streetLights";
import {isStoryMode} from "~/app/storyMode";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import PeopleSystem from "~/app/systems/PeopleSystem";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

/** 估：the tube under the ceiling of the arcade: how strong, how far it reaches, metres, and how high it hangs */
const Power = 22;
const Reach = 14;
const High = 2.75;
/** What is left of the light in the rooms when the lamp is off after dark */
const Dark = 0.14;

/** How bright the rooms are (interiors.ts), 1 as in every other game: nobody but the player has a switch, and only for the own house */
export const RoomLight = {share: 1};

/** The lamp of the player's house in the survival story (#1148, W5): it shows who stands at the door, and is seen from the street */
export default function createHomeLamp(context: ThreeContext): ThreePart {
	// no light more in the other games: another number of them means other shaders
	if (!isStoryMode) {
		return {};
	}

	const light = new THREE.PointLight(0xffe2b0, 0, Reach, 1.6);

	context.world.add(light);

	return {
		update(): void {
			const survival = context.systemManager.getSystem(PeopleSystem).survival;
			const lamp = survival?.lamp;
			// the town has its light until the power is off (W6); in the other games it never has
			StreetPower.isOn = survival?.hasPower ?? false;
			const night = THREE.MathUtils.clamp(context.systemManager.getSystem(MapTimeSystem).sunDirection.y / 0.07, 0, 1) * (1 - context.mapShare);

			light.intensity = lamp?.isOn ? night * Power : 0;
			RoomLight.share = lamp && lamp.isNear && !lamp.isOn ? 1 - night * (1 - Dark) : 1;

			if (lamp) {
				light.position.set(lamp.x, lamp.floor + High * lamp.scale, lamp.z);
			}
		}
	};
}
