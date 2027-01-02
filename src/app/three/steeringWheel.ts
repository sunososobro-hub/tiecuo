import * as THREE from 'three/webgpu';
import {CockpitMounts} from "~/app/vehicles/cockpitMounts";

// How the steering wheel of the car's inside stands and turns (meshmoor#581). Where it is and about what it turns is in the model (#1467)

/** How far it turns at full lock, radians */
export const WheelTurn = 2.2;

const axis = new THREE.Vector3();

/**
 * For a wheel that hangs beside the stretched inside, not in it: turned under a stretch it would be an egg that rolls.
 * It stays round, only its middle moves with the width of the car.
 * @param steer -1 to 1, to the right is positive
 * @param across how much wider than the model the car is
 * @param mounts of the model; the group around the wheel stands where the eyes are
 */
export function poseWheel(
	wheel: InstanceType<typeof THREE.Object3D>, steer: number, across: number, {eye, steering}: CockpitMounts, turn: number = WheelTurn
): void {
	wheel.position.set((steering.at[0] - eye[0]) * across, steering.at[1] - eye[1], steering.at[2] - eye[2]);
	// counted from the driver's side, so to the right is less
	wheel.quaternion.setFromAxisAngle(axis.set(...steering.axis), -steer * turn);
}
