import * as THREE from 'three/webgpu';
import {uniform} from 'three/tsl';
import HandsSystem, {HandPart} from "~/app/systems/HandsSystem";
import PeopleSystem from "~/app/systems/PeopleSystem";
import {createFlash, createHandMesh} from "~/app/three/hands";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import Vec3 from "~/lib/math/Vec3";

/** The fire at the muzzle is a little larger out in the world than the one before the eyes */
const FlashScale = 1.4;
const FlashSeconds = 0.07;
/** The muzzle of the carbine, in the gun's own metres (heldWeapon.ts) */
const Muzzle = new Vec3(0, 0.078, 0.6);

/** The gun in the hands of the player's body, seen from behind the shoulder (#592) */
export default function createHeldGun(context: ThreeContext): ThreePart {
	const holder = new THREE.Group();
	const meshes: Map<HandPart, any> = new Map();
	const strength = uniform(0);
	const turn = uniform(0);
	const flash = createFlash(strength, turn);
	let shots = 0;
	let sinceShot = Infinity;

	flash.scale.setScalar(1e-4);
	holder.add(flash);
	context.world.add(holder);

	return {
		update(deltaTime: number): void {
			const people = context.systemManager.getSystem(PeopleSystem);
			const gun = people.cast?.playerGun;

			sinceShot = people.swings === shots ? sinceShot + deltaTime : 0;

			if (people.swings !== shots) {
				shots = people.swings;
				turn.value = Math.random() * Math.PI * 2;
			}

			for (const mesh of meshes.values()) {
				mesh.visible = false;
			}

			strength.value = 0;
			flash.scale.setScalar(1e-4);

			if (!gun || !people.held) {
				return;
			}

			const parts = context.systemManager.getSystem(HandsSystem).weaponParts(people.held);

			for (const part of parts) {
				const matrix = part.isMagazine ? gun.magazine : gun.weapon;

				if (!meshes.has(part)) {
					const made = createHandMesh(part);

					made.castShadow = true;
					made.receiveShadow = true;
					meshes.set(part, made);
					holder.add(made);
				}

				const mesh = meshes.get(part);

				if (matrix) {
					mesh.visible = true;
					mesh.matrix.fromArray(matrix.values);
					mesh.matrixWorldNeedsUpdate = true;
				}
			}

			if (parts.length > 0 && sinceShot < FlashSeconds) {
				const at = Vec3.applyMatrix4(Muzzle, gun.weapon);
				// towards the camera, as the one before the eyes is
				flash.position.set(at.x, at.y, at.z);
				flash.quaternion.copy(context.camera.quaternion);
				flash.scale.setScalar(FlashScale * Math.hypot(...Array.from(gun.weapon.values).slice(0, 3)));
				strength.value = 1 - sinceShot / FlashSeconds;
			}
		}
	};
}
