import * as THREE from 'three/webgpu';

// How the steering wheel of the car's inside stands and turns (meshmoor#581)

/** Its middle in the model, metres */
export const WheelMiddle = new THREE.Vector3(0.36, 1.115, 0.075);
/** What it turns about in the model: out of the hub, towards the driver (meshmoor, styles/modern/realistic/README.md) */
export const WheelAxis = new THREE.Vector3(0, 0.4695, -0.8829).normalize();
/** How far it turns at full lock, radians */
export const WheelTurn = 2.2;

/**
 * For a wheel that hangs beside the stretched inside, not in it: turned under a stretch it would be an egg that rolls.
 * It stays round, only its middle moves with the width of the car.
 * @param steer -1 to 1, to the right is positive
 * @param across how much wider than the model the car is
 * @param eye where the driver's eyes are in the model, which is where the group around it stands
 */
export function poseWheel(
	wheel: InstanceType<typeof THREE.Object3D>, steer: number, across: number, eye: InstanceType<typeof THREE.Vector3>,
	turn: number = WheelTurn
): void {
	wheel.position.copy(WheelMiddle).sub(eye);
	wheel.position.x *= across;
	// counted from the driver's side, so to the right is less
	wheel.quaternion.setFromAxisAngle(WheelAxis, -steer * turn);
}
