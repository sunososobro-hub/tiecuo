import * as THREE from 'three/webgpu';
import {texture, uv} from 'three/tsl';
import parseGLB from "~/app/objects/models/parseGLB";
import ModelLibrary from "~/app/world/ModelLibrary";
import SceneSystem from "~/app/systems/SceneSystem";
import {buildModel, fetchReserved, joinPlain, toTexture} from "~/app/three/sceneryModels";
import createWorship from "~/app/three/templeWorship";
import {standing} from "~/app/three/town";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {isIslandShown} from "~/lib/scenery/island";
import {TempleConfig, TemplePose, toTemple} from "~/lib/scenery/temple";
import {Areas} from "~/lib/scenery/town";

// The four of the temple of the island and what stands before them (#1033). Only the scenery mode asks for any of its files, and
// only once somebody is near. The building is a part of the town (town.ts, #1194)

/** Meters: it is all inside, nothing of it is seen from farther away */
const LoadWithin = 150;
/** How far the pictures of the four turn after whoever looks: from the farthest corner they are still not seen edge on */
const Turn = 75 * Math.PI / 180;
/** Seconds before a file that did not come is asked for again */
const RetryAfter = 30;

const fetchFile = (file: string): Promise<ArrayBuffer> => fetchReserved('temple', file);

/** A cut-out picture standing on the middle of its lower edge */
async function buildStandee(file: string, [width, height]: number[]): Promise<any> {
	const map = await toTexture({bytes: new Uint8Array(await fetchFile(file)), type: 'image/webp'});
	const geometry = new THREE.PlaneGeometry(width, height).translate(0, height / 2, 0);
	const uvs = geometry.getAttribute('uv');

	for (let i = 0; i < uvs.count; i++) {
		uvs.setY(i, 1 - uvs.getY(i));
	}

	const material = new THREE.MeshStandardNodeMaterial({map, roughness: 0.9, metalness: 0});

	material.alphaTest = 0.5;
	// the hall is dim under its roof
	material.emissiveNode = texture(map, uv()).rgb.mul(0.3);

	const mesh = new THREE.Mesh(geometry, material);

	mesh.rotation.order = 'YXZ';
	return mesh;
}

export default function createTemple(context: ThreeContext): ThreePart {
	if (!isIslandShown()) {
		return {};
	}

	const {systemManager} = context;
	const group = new THREE.Group();
	const standees: {mesh: any; x: number; z: number}[] = [];
	let loading = false;
	let loaded = false;
	let wait = 0;
	let worship: ReturnType<typeof createWorship> = null;

	const kept: Map<string, Promise<any>> = new Map();
	const load = async (): Promise<void> => {
		const getModel = (name: string): Promise<any> => {
			const {file, slot, type, size} = TempleConfig.files[name];

			if (!kept.has(name)) {
				kept.set(name, type === 'standee' ? buildStandee(file, size) :
					(slot ? ModelLibrary.loadModel(slot) : fetchFile(file).then(parseGLB)).then(glb => buildModel(joinPlain(glb))));
			}

			return kept.get(name);
		};
		const made = await Promise.all(TempleConfig.place.map(async ({item, at, tilt, scale, stretch}) => {
			const object = (await getModel(item)).clone();
			const {height, type} = TempleConfig.files[item];

			object.position.set(at[0], at[1], at[2]);
			object.rotation.x = tilt ?? 0;

			if (height) {
				const box = new THREE.Box3();

				object.children.forEach((mesh: any) => {
					mesh.geometry.computeBoundingBox();
					box.union(mesh.geometry.boundingBox);
				});
				object.scale.setScalar(height / (box.max.y - box.min.y));
				object.position.y -= box.min.y * object.scale.y;
			} else {
				object.scale.setScalar(scale ?? 1);
				object.scale.y *= stretch ?? 1;
			}

			if (type === 'standee') {
				standees.push({mesh: object, x: at[0], z: at[2]});
			}

			return object;
		}));

		group.add(...made);
		group.position.set(TemplePose.x, TemplePose.y, TemplePose.z);
		group.rotation.y = TemplePose.turn;
		group.scale.setScalar(TemplePose.scale);
		await context.warmup.prepare(group);
		context.world.add(group);
		group.visible = false;
		loaded = true;
		worship = createWorship(context, group, getModel);
	};
	return {
		update(deltaTime: number): void {
			wait = Math.max(0, wait - deltaTime);

			const camera = systemManager.getSystem(SceneSystem).objects.camera.position;
			const from = toTemple(camera.x, camera.z);
			const near = Math.hypot(from.x, from.z, camera.y / TemplePose.scale - TempleConfig.site.y) < LoadWithin;

			if (!loaded) {
				if (near && !loading && wait === 0) {
					loading = true;
					load().catch(e => {
						console.error('Could not load the temple', e);
						standees.length = 0;
						wait = RetryAfter;
					}).finally(() => loading = false);
				}

				return;
			}

			group.visible = near && standing.has(Areas[0]) && context.mapShare < 1;
			worship.update(deltaTime);

			for (const {mesh, x, z} of standees) {
				const yaw = Math.atan2(from.x - x, from.z - z);

				mesh.rotation.y = Math.max(-Turn, Math.min(Turn, yaw));
			}
		}
	};
}
