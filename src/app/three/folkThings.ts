import * as THREE from 'three/webgpu';
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import ModelLibrary from "~/app/world/ModelLibrary";
import PeopleSystem from "~/app/systems/PeopleSystem";
import {buildModel, fetchReserved, joinPlain} from "~/app/three/sceneryModels";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import createIslandLife from "~/app/three/islandLife";
import {IslandRise, IslandScale, isIslandShown, toMap} from "~/lib/scenery/island";
import type {FolkThing} from "~/lib/scenery/folk";
import type {HeldThing} from "~/app/world/folk/IslandFolk";

// What the people of the island hold and wear on the head, what they have put down beside them, and the animals (#1194). Who holds
// what: world/folk/IslandFolk.ts; how it is held: `things` in src/resources/reserved/town/folk.json

/** So many of a kind at once */
const Most = 24;
/** Farther away a stick of incense is no pixel wide, meters */
const ShownWithin = 32;
const RetryAfter = 30;
const File = 'folk_things.glb';

/** One thing of the file as a model by itself */
export type ThingModel = (name: string) => any;

/** Where the nodes of the file are, each as the one part of a model */
async function loadThings(): Promise<ThingModel> {
	const glb = parseGLB(await fetchReserved('town', File));
	const model = await buildModel(glb);

	return name => model.children[glb.parts.findIndex(({node}) => node === name)];
}

const euler = new THREE.Euler();
const quaternion = new THREE.Quaternion();
const own = new THREE.Matrix4();
const size = new THREE.Vector3();
const place = new THREE.Vector3();

/** Where a thing is on the bone it hangs on, or from the middle between the hands */
function getOwn({at: [x, y, z], turn: [rx, ry, rz] = [0, 0, 0], scale = 1}: FolkThing, around: number[]): any {
	return own.compose(
		place.set(x + around[0], y + around[1], z + around[2]), quaternion.setFromEuler(euler.set(rx, ry, rz)), size.setScalar(scale)
	);
}

/** In map units around `origin`. Null while that body is not worked out yet */
function getMatrix(target: any, {man, bones}: HeldThing, thing: FolkThing, origin: {x: number; z: number}): any {
	if (!man.ready) {
		return null;
	}

	if (thing.bone === 'hands' || thing.bone === 'L' || thing.bone === 'R') {
		const [one, other] = (thing.bone === 'hands' ? ['L', 'R'] : [thing.bone, thing.bone]).map(side => ({...man.hand(side as 'L' | 'R')}));

		// upright whatever the wrist does, turned as he is
		target.makeRotationY(man.turn).scale(size.setScalar(man.scale))
			.setPosition((one.x + other.x) / 2 - origin.x, (one.y + other.y) / 2, (one.z + other.z) / 2 - origin.z);

		return target.multiply(getOwn(thing, [0, 0, 0]));
	}

	const index = bones.findIndex(({name}) => name === thing.bone);
	const [a, b, c, x, d, e, f, y, g, h, i, z] = man.bones.subarray(index * 12, index * 12 + 12);

	target.set(a, b, c, x + man.x - origin.x, d, e, f, y + man.y, g, h, i, z + man.z - origin.z, 0, 0, 0, 1);

	return target.multiply(getOwn(thing, bones[index].at));
}

export default function createFolkThings(context: ThreeContext): ThreePart {
	if (!isIslandShown()) {
		return {};
	}

	const people = context.systemManager.getSystem(PeopleSystem);
	const origin = toMap(0, 0);
	const holder = new THREE.Group();
	const meshes: Map<string, any[]> = new Map();
	const matrix = new THREE.Matrix4();
	const ground = new THREE.Group();
	const put: {object: any; hours?: number[]; x: number; z: number}[] = [];
	let getThing: ThingModel = null;
	let life: ReturnType<typeof createIslandLife> = null;
	let state: 'gone' | 'loading' | 'there' = 'gone';
	let wait = 0;

	holder.position.set(origin.x, 0, origin.z);
	ground.position.copy(holder.position);
	ground.rotation.y = -Math.PI / 2;
	ground.scale.set(IslandScale, IslandRise, IslandScale);

	const addKind = (name: string, models: any[]): void => {
		meshes.set(name, models.map(({geometry, material}) => {
			const mesh = new THREE.InstancedMesh(geometry, material, Most);

			mesh.count = 0;
			mesh.frustumCulled = false;
			mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
			holder.add(mesh);

			return mesh;
		}));
	};

	const load = async (): Promise<void> => {
		const {things, placed} = people.folk.file;

		getThing = await loadThings();

		for (const [name, {slot}] of Object.entries(things)) {
			if (!slot) {
				addKind(name, [getThing(name)]);
				continue;
			}

			const glb: GLBGeometry = joinPlain(await ModelLibrary.loadModel(slot));

			addKind(name, (await buildModel(glb)).children);
		}

		for (const {thing, at: [x, y, z, turn], hours} of placed) {
			const {geometry, material} = getThing(thing);
			const object = new THREE.Mesh(geometry, material);

			object.position.set(x, y, z);
			object.rotation.y = turn;
			object.receiveShadow = true;
			ground.add(object);
			put.push({object, hours, x, z});
		}

		life = createIslandLife(context, ground, getThing, people.folk.file.life);
		await life.load();
		await context.warmup.prepare(holder);
		await context.warmup.prepare(ground);
		context.world.add(holder, ground);
		state = 'there';
	};

	return {
		update(deltaTime: number): void {
			wait -= deltaTime;

			if (state === 'gone' && people.folk?.file && wait <= 0) {
				state = 'loading';
				load().catch(e => {
					console.error('The people of the island have empty hands', e);
					state = 'gone';
					wait = RetryAfter;
					meshes.clear();
					put.length = 0;
					holder.clear();
					ground.clear();
				});
			}

			if (state !== 'there') {
				return;
			}

			holder.visible = ground.visible = context.mapShare < 1;

			const counts: Record<string, number> = {};

			for (const held of people.folk.held) {
				const kind = meshes.get(held.name);
				const count = counts[held.name] ?? 0;

				if (!kind || count === Most || held.man.away > ShownWithin || !getMatrix(matrix, held, people.folk.file.things[held.name], origin)) {
					continue;
				}

				kind.forEach(mesh => mesh.setMatrixAt(count, matrix));
				counts[held.name] = count + 1;
			}

			for (const [name, kind] of meshes) {
				for (const mesh of kind) {
					mesh.count = counts[name] ?? 0;
					mesh.visible = mesh.count > 0;
					mesh.instanceMatrix.needsUpdate = mesh.visible;
				}
			}

			put.forEach(({object, hours, x, z}) => {
				object.visible = people.folk.isHour(hours) && people.folk.getDistance(x, z) < ShownWithin * 1.5;
			});
			life.update(deltaTime, people.folk);
		}
	};
}
