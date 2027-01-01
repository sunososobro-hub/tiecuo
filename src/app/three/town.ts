import * as THREE from 'three/webgpu';
import parseGLB from "~/app/objects/models/parseGLB";
import ModelLibrary from "~/app/world/ModelLibrary";
import ControlsSystem from "~/app/systems/ControlsSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import Config from "~/app/Config";
import addTownGround from "~/app/controls/townGround";
import {buildModel, fetchReserved, joinPlain} from "~/app/three/sceneryModels";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {IslandScale, isIslandShown, toIsland, toMap} from "~/lib/scenery/island";
import {Area, Areas, getDistance} from "~/lib/scenery/town";

// The town of the island (#1194): each area is loaded when somebody comes near, its small things only from close by, and let go
// of far away. In the scenery mode only. What stands where is in src/resources/reserved/town

/** Meters from the box of an area */
const LoadWithin = 600;
const LoadNearWithin = 150;
/** Shown a little longer than that, so that it does not come and go */
const ShowNearWithin = 90;
const LetGo = 1.3;
/** Seconds before a file that did not come is asked for again */
const RetryAfter = 30;

/** The map: x to the north, z to the east; the island: x to the east, z to the south */
const Turn = -Math.PI / 2;

/** All things of one kind, drawn at once */
async function buildProps(slot: string, places: number[][]): Promise<any> {
	const model = await buildModel(joinPlain(await ModelLibrary.loadModel(slot)));
	const group = new THREE.Group();
	const place = new THREE.Object3D();

	for (const {geometry, material} of model.children) {
		const mesh = new THREE.InstancedMesh(geometry, material, places.length);

		places.forEach(([x, y, z, turn, scale, wide = scale], i) => {
			place.position.set(x, y, z);
			place.rotation.y = turn;
			place.scale.set(wide, scale, wide);
			place.updateMatrix();
			mesh.setMatrixAt(i, place.matrix);
		});
		mesh.computeBoundingSphere();
		mesh.receiveShadow = true;
		group.add(mesh);
	}

	return group;
}

/** Whose walls are up. Without them nothing inside is shown: it would hang in the air */
export const standing: Set<Area> = new Set();

interface Piece {
	group: any;
	state: 'gone' | 'loading' | 'there';
	wait: number;
	load: () => Promise<any[]>;
}

function dispose(group: any): void {
	group.traverse((object: any) => {
		object.geometry?.dispose();
		object.material?.map?.dispose();
		object.material?.dispose();
		object.dispose?.();
	});
	group.clear();
}

function createArea(context: ThreeContext, area: Area): (x: number, z: number, height: number, deltaTime: number) => void {
	const origin = toMap(0, 0);
	const far: Piece = {
		group: new THREE.Group(), state: 'gone', wait: 0,
		load: async () => [await buildModel(parseGLB(await fetchReserved('town', area.files.far)), true)]
	};
	const near: Piece = {
		group: new THREE.Group(), state: 'gone', wait: 0,
		load: async () => {
			const small = await buildModel(parseGLB(await fetchReserved('town', area.files.near)), true);
			const props = await Promise.all(Object.entries(area.props).map(([slot, places]) => buildProps(slot, places)));

			// their shadows are too small for what they cost
			small.children.forEach((mesh: any) => mesh.castShadow = false);
			return [small, ...props];
		}
	};
	let hasGround = false;

	for (const {group} of [far, near]) {
		group.position.set(origin.x, 0, origin.z);
		group.rotation.y = Turn;
		group.scale.setScalar(IslandScale);
	}

	const keep = (piece: Piece, distance: number, within: number, deltaTime: number): void => {
		piece.wait = Math.max(0, piece.wait - deltaTime);

		if (piece.state === 'there' && distance > within * LetGo) {
			context.world.remove(piece.group);
			dispose(piece.group);
			piece.state = 'gone';
		}

		if (piece.state !== 'gone' || distance > within || piece.wait > 0) {
			return;
		}

		piece.state = 'loading';
		piece.load().then(async made => {
			piece.group.add(...made);
			await context.warmup.prepare(piece.group);
			context.world.add(piece.group);
			piece.state = 'there';
		}).catch(e => {
			console.error('Could not load a part of the town', e);
			dispose(piece.group);
			piece.state = 'gone';
			piece.wait = RetryAfter;
		});
	};

	return (x, z, height, deltaTime) => {
		const distance = Math.hypot(getDistance(area, x, z), Math.max(0, height - 60));
		const isShown = context.mapShare < 1;

		keep(far, distance, LoadWithin, deltaTime);

		if (far.state === 'there') {
			standing.add(area);
			keep(near, distance, LoadNearWithin, deltaTime);
		} else {
			standing.delete(area);
		}

		far.group.visible = isShown;
		near.group.visible = isShown && distance < ShowNearWithin;

		const collision = context.systemManager.getSystem(ControlsSystem).collision;

		if (!hasGround && collision && distance < LoadWithin) {
			hasGround = true;
			addTownGround(collision, area, Config.TileSize);
		}
	};
}

export default function createTown(context: ThreeContext): ThreePart {
	if (!isIslandShown()) {
		return {};
	}

	const areas = Areas.map(area => createArea(context, area));

	return {
		update(deltaTime: number): void {
			const camera = context.systemManager.getSystem(SceneSystem).objects.camera.position;
			const {x, z} = toIsland(camera.x, camera.z);

			areas.forEach(update => update(x, z, camera.y / IslandScale, deltaTime));
		}
	};
}
