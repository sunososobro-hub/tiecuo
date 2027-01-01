import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {createManta, createShoal, Swimmers} from '../../../../partmoor/shoal/shoal.js';
import {createUnderwaterView} from '../../../../partmoor/underwaterview/world/land/underwaterview.js';
import ModelLibrary from "~/app/world/ModelLibrary";
import {isPhone} from "~/app/three/engineChoice";
import {buildStandIn, Detail, Kind} from "~/app/three/reef/standIns";
import {growClump, ReefCell, ReefKind, ReefKinds} from "~/app/three/reef/scatter";
import type {ThreeContext} from "~/app/three/parts";
import {toIsland, toMap} from "~/lib/scenery/island";
import {getSeaLift} from "~/lib/scenery/seaLift";
import {SnorkelConfig} from "~/lib/scenery/snorkel";

// The water of the sea one snorkels in (#1032, #1208): its colour, the light on the bottom and the surface from below are partmoor's
// `underwaterview`, the fish, rays and turtles its `shoal`. Which model each kind of life is stands in `scenery.snorkel.life`: a name
// of `models`, or nothing for the stand-in grown by rules (reef/standIns.ts)

interface Model {
	geometry: any;
	material: any;
}

async function loadLife(kind: Kind | 'turtle', detail: Detail): Promise<Model> {
	const name = SnorkelConfig.life[kind];

	// there is no stand-in for a turtle: it is only asked for by name
	if (!name && kind !== 'turtle') {
		return buildStandIn(kind, 1, detail);
	}

	// one surface with its colours and one picture at most: what meshmoor#455 asks for
	const glb = await ModelLibrary.loadModel(name, detail === 'phone' && kind === 'turtle' ? 'far' : 'near');
	const geometry = new THREE.BufferGeometry();
	const image = glb.parts.find(part => part.image)?.image;
	let map: any = null;

	for (const [key, array, size] of [['position', glb.position, 3], ['normal', glb.normal, 3], ['color', glb.color, 3], ['uv', glb.uv, 2]] as const) {
		geometry.setAttribute(key, new THREE.BufferAttribute(array, size));
	}

	geometry.setIndex(new THREE.BufferAttribute(glb.indices, 1));
	geometry.computeBoundingSphere();

	if (image) {
		map = new THREE.Texture(await createImageBitmap(new Blob([image.bytes as BlobPart], {type: image.type})));
		map.colorSpace = THREE.SRGBColorSpace;
		map.flipY = false;
		map.needsUpdate = true;
	}

	return {geometry, material: new THREE.MeshLambertNodeMaterial({map, vertexColors: true, side: THREE.DoubleSide})};
}

/** Most of one kind drawn at once */
const Most: Record<ReefKind, number> = {coral: 360, fan: 180, tube: 150, barrel: 90, grass: 240, rock: 340};
/** Meters around the swimmer in which the reef is there: the water hides what is farther */
const Near = 42;
/** Meters around where the reef was laid out in which a computer draws the stand-ins with all their segments */
const Fine = 22;
/** The kinds of which there is a finer shape */
const HasFine: readonly ReefKind[] = ['coral', 'fan', 'tube', 'barrel'];
/** Meters the swimmer goes before the reef is laid out again */
const Step = 7;
/** Mercator meters from the middle of what is drawn at which it moves to the swimmer */
const Far = 1500;
/** Meters from the swimmer at which a school is brought back to them */
const Lost = 45;

interface School {
	swimmers: Swimmers;
	/** Least meters of water it wants */
	depth: number;
	/** Meters from the swimmer it is put at, and which way round them */
	away: number;
	angle: number;
	/** Meters over the bottom */
	height: number;
	/** Its way goes from near the bottom up to the surface and back: a turtle takes a breath */
	isBreathing?: boolean;
	at: {x: number; z: number};
}

export interface Reef {
	/** Before every frame; `ground` is the sea bottom, shown with the reef */
	update(deltaTime: number, ground: any, position: {x: number; z: number}): void;
	/** Before the bottom is first drawn */
	apply<T>(material: T): T;
}

/** @param getFloor below 0 where there is sea, null elsewhere. Map units */
export default async function createReef(context: ThreeContext, getFloor: (x: number, z: number) => number | null): Promise<Reef> {
	const low = isPhone();
	const view = createUnderwaterView(THREE, TSL, {level: 0, color: [0.12, 0.55, 0.85], clarity: 0.8, light: 0.5, quality: low ? 'low' : 'high'});

	// before the models come: most of the town is not drawn yet, and need not be built twice
	view.attach(context.scene);
	context.scene.add(view.object);

	const group = new THREE.Group();
	const meshes = {} as Record<ReefKind, any>;
	const fineMeshes: Partial<Record<ReefKind, any>> = {};
	const schools: School[] = [];
	const matrix = new THREE.Matrix4();
	const up = new THREE.Vector3(0, 1, 0);
	const turn = new THREE.Quaternion();
	let center: {x: number; z: number} = null;
	let laid: {x: number; z: number} = null;
	let isReady = false;

	const addKind = async (kind: ReefKind, detail: Detail): Promise<any> => {
		const {geometry, material} = await loadLife(kind, detail);
		const mesh = new THREE.InstancedMesh(geometry, view.apply(material), low ? Math.round(Most[kind] * 0.6) : Most[kind]);

		mesh.count = 0;
		mesh.frustumCulled = false;
		group.add(mesh);
		return mesh;
	};

	for (const kind of ReefKinds) {
		meshes[kind] = await addKind(kind, low ? 'phone' : 'far');

		// a model of the library has one shape
		if (!low && HasFine.includes(kind) && !SnorkelConfig.life[kind]) {
			fineMeshes[kind] = await addKind(kind, 'near');
		}
	}

	const fish = await loadLife('fish', low ? 'phone' : 'near');
	const ray = await loadLife('manta', low ? 'phone' : 'near');
	const addSchool = (swimmers: Swimmers, depth: number, away: number, angle: number, height: number, isBreathing?: boolean): void => {
		swimmers.object.children.forEach((mesh: any) => view.apply(mesh.material));
		group.add(swimmers.object);
		schools.push({swimmers, depth, away, angle, height, isBreathing, at: null});
	};

	addSchool(createShoal(THREE, TSL, {
		model: fish, count: low ? 45 : 90, range: [5, 4], spread: [4, 1.6, 1.2], speed: 0.7, size: 1, bob: 0.4, seed: 3
	}), 1.8, 7, 0.4, 1.2);
	addSchool(createShoal(THREE, TSL, {
		model: fish, count: low ? 30 : 60, range: [7, 6], spread: [6, 2, 1.5], speed: -0.9, size: 1.6, bob: 0.5, seed: 11
	}), 2.5, 12, -1.1, 1.6);
	addSchool(createManta(THREE, TSL, {
		model: ray, count: low ? 1 : 2, range: [10, 8], speed: 0.9, bob: 0.5, flee: {radius: 4}, seed: 5
	}), 4, 18, 2.2, 1.5);

	// the green turtles: the front flippers beat like a ray's wings and the shell stays still; they swim off when one comes close
	if (SnorkelConfig.life.turtle) {
		try {
			addSchool(createManta(THREE, TSL, {
				model: await loadLife('turtle', low ? 'phone' : 'near'), count: low ? 1 : 2, range: [7, 5], spread: [0, 3, 0.6],
				speed: 0.35, beat: 0.35, flap: 0.32, rigid: 0.55, sway: 0, bank: 0.18, flee: {radius: 3, regroup: 4}, seed: 7
			}), 2.5, 8, 0, 0, true);
		} catch (error) {
			console.error('turtle:', error);
		}
	}

	/** Water over the bottom at a place of the island's own meters; 0 on land and where the heights are not there */
	const depthAt = (x: number, z: number): number => {
		const at = toMap(x, z);

		return Math.max(0, -(getFloor(at.x, at.z) ?? 0));
	};

	const lay = (x: number, z: number): void => {
		const counts = Object.fromEntries(ReefKinds.map(kind => [kind, 0])) as Record<ReefKind, number>;
		const fineCounts = {...counts};
		const reach = Math.ceil(Near / ReefCell);
		const [ci, cj] = [Math.floor(x / ReefCell), Math.floor(z / ReefCell)];
		const squares: [number, number][] = [];

		for (let i = -reach; i <= reach; i++) {
			for (let j = -reach; j <= reach; j++) {
				if (Math.hypot(i, j) <= reach) {
					squares.push([i, j]);
				}
			}
		}

		// the nearest first, so that what does not fit is what is farthest
		squares.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

		for (const [i, j] of squares) {
			for (const plant of growClump(ci + i, cj + j)) {
				const depth = depthAt(plant.x, plant.z);

				// `Most` is for the two shapes of a kind together
				// no reef in deep water
				if (counts[plant.kind] + fineCounts[plant.kind] >= meshes[plant.kind].instanceMatrix.count || depth < 0.9 || depth > SnorkelConfig.sea.reefDepth) {
					continue;
				}

				const at = toMap(plant.x, plant.z);
				// nothing sticks out of the water
				const size = Math.min(plant.size * 1.5, depth * 0.8);

				matrix.compose(
					new THREE.Vector3(at.x - center.x, -depth, at.z - center.z),
					turn.setFromAxisAngle(up, plant.turn),
					new THREE.Vector3(size, size, size)
				);
				const isFine = fineMeshes[plant.kind] && Math.hypot(plant.x - x, plant.z - z) < Fine;

				if (isFine) {
					fineMeshes[plant.kind].setMatrixAt(fineCounts[plant.kind]++, matrix);
				} else {
					meshes[plant.kind].setMatrixAt(counts[plant.kind]++, matrix);
				}
			}
		}

		for (const kind of ReefKinds) {
			meshes[kind].count = counts[kind];
			meshes[kind].instanceMatrix.needsUpdate = true;

			if (fineMeshes[kind]) {
				fineMeshes[kind].count = fineCounts[kind];
				fineMeshes[kind].instanceMatrix.needsUpdate = true;
			}
		}
	};

	/** Somewhere near the swimmer with water enough */
	const place = (school: School, x: number, z: number): void => {
		for (let i = 0; i < 16; i++) {
			const angle = school.angle + i * 2.4;
			const [px, pz] = [x + Math.cos(angle) * school.away, z + Math.sin(angle) * school.away];
			const depth = depthAt(px, pz);

			if (depth < school.depth) {
				continue;
			}

			const at = toMap(px, pz);
			const y = -depth + school.height;

			school.at = {x: px, z: pz};
			school.swimmers.set(school.isBreathing ?
				{at: [at.x - center.x, -depth * 0.45, at.z - center.z], bob: depth * 0.42, between: [-depth * 0.8, -0.18]} :
				{at: [at.x - center.x, Math.min(y, -0.6), at.z - center.z], between: [-depth + 0.4, -0.3]});
			return;
		}
	};

	return {
		apply: <T>(material: T): T => view.apply(material),

		update(deltaTime: number, ground: any, position: {x: number; z: number}): void {
			// in the trough of a wave the eyes are still above the water (#1293)
			view.set({sun: context.view.sun.value.toArray(), level: getSeaLift()});

			const under = view.update(context.renderer, context.camera, deltaTime) > 0;
			const here = toIsland(position.x, position.z);

			if (!center && ground) {
				center = {x: ground.position.x, z: ground.position.z};
				group.position.set(center.x, 0, center.z);
				lay(here.x, here.z);
				laid = here;
				context.warmup.prepare(group).then(() => {
					context.world.add(group);
					isReady = true;
				});
			}

			if (!isReady) {
				return;
			}

			// one who went to another shore
			if (under && Math.hypot(position.x - center.x, position.z - center.z) > Far) {
				center = {x: position.x, z: position.z};
				group.position.set(center.x, 0, center.z);
				schools.forEach(school => school.at = null);
				laid = null;
			}

			group.visible = under;

			if (!under) {
				return;
			}

			if (!laid || Math.hypot(here.x - laid.x, here.z - laid.z) > Step) {
				lay(here.x, here.z);
				laid = here;
			}

			for (const school of schools) {
				if (!school.at || Math.hypot(here.x - school.at.x, here.z - school.at.z) > Lost) {
					place(school, here.x, here.z);
				}

				school.swimmers.object.visible = school.at !== null;
				school.swimmers.update(deltaTime, context.camera.position);
			}
		}
	};
}
