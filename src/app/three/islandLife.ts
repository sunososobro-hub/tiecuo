import * as THREE from 'three/webgpu';
import {attribute, float, mix, positionLocal, sin, cos, step} from 'three/tsl';
import ModelLibrary from "~/app/world/ModelLibrary";
import {buildModel, joinPlain} from "~/app/three/sceneryModels";
import type {ThreeContext} from "~/app/three/parts";
import type {ThingModel} from "~/app/three/folkThings";
import {getPlace, IslandLife, planRound, Round} from "~/lib/scenery/folk";

// The animals of the island and the petals of its cherry trees (#1194): where they are is `life` in
// src/resources/reserved/town/folk.json. In the island's own meters: `ground` is turned and scaled for the map
// 自己寫 動物：partmoor 的 shoal 是海裡的一大群，這裡是池子裡幾條魚、路上幾隻鵝，照固定的路線走

/** Of whoever looks: where, and whether it is a certain hour there */
interface Viewer {
	getDistance(x: number, z: number): number;
	isHour(hours?: number[]): boolean;
	me: {x: number; z: number};
}

/** Somebody throws food into a basin (islandPlay.ts): where, in the island's own meters, and for how many seconds more they come for it */
export const koiFood = {x: 0, z: 0, until: 0};
const KoiCome = 3;

const Day = [5.5, 18.6];
const NearWater = 70;
const FarBirds = 420;
const Around = Math.PI * 2;

/** The same number is always the same chance, 0 to 1 */
const chance = (seed: number): number => {
	const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;

	return value - Math.floor(value);
};

const object = new THREE.Object3D();

object.rotation.order = 'YXZ';

/** Puts one of many somewhere */
function set(mesh: any, index: number, x: number, y: number, z: number, turn: number, pitch: number = 0, roll: number = 0, scale: number = 1, wide: number = 1): void {
	object.position.set(x, y, z);
	object.rotation.set(pitch, turn, roll);
	object.scale.set(scale * wide, scale, scale);
	object.updateMatrix();
	mesh.setMatrixAt(index, object.matrix);
}

const part = new THREE.Matrix4();
const partTurn = new THREE.Euler();

/** Something that hangs on what was set last: a wing, a leg */
function setPart(mesh: any, index: number, [x, y, z]: number[], [rx, ry, rz]: number[], mirror: number = 1): void {
	part.makeRotationFromEuler(partTurn.set(rx, ry, rz)).setPosition(x, y, z);

	if (mirror < 0) {
		part.scale(new THREE.Vector3(-1, 1, 1));
	}

	mesh.setMatrixAt(index, part.premultiply(object.matrix));
}

/** White with red, gold, red with white, white with orange, white with black: the first color, the second and from where on it shows */
const Koi = [[0.95, 0.92, 0.86, 0.76, 0.018, 0.003, 0.42], [1, 0.19, 0.005, 0.95, 0.92, 0.86, 0.72], [0.93, 0.48, 0.01, 0.93, 0.48, 0.01, 2],
	[0.79, 0.023, 0.004, 0.95, 0.92, 0.86, 0.6], [0.95, 0.92, 0.86, 1, 0.13, 0.003, 0.5], [0.95, 0.92, 0.86, 0.013, 0.01, 0.009, 0.7]];
const KoiSize = 0.78;
const HawkTip = 0.35;
const DolphinLeap = {seconds: 1.5, height: 2.4, every: 9};
const PetalsPerTree = 18;
const PetalSize = 0.07;
const Butterflies = 10;
const ButterflyColors = [[0.95, 0.93, 0.83], [0.95, 0.71, 0.07], [0.95, 0.32, 0.04], [0.34, 0.57, 0.95], [0.8, 1, 0.16]];

export default function createIslandLife(context: ThreeContext, ground: any, getThing: ThingModel, life: IslandLife): {
	load: () => Promise<void>; update: (deltaTime: number, viewer: Viewer) => void;
} {
	const kinds: {meshes: any[]; isNear: (viewer: Viewer) => boolean; move: (time: number, viewer: Viewer, deltaTime: number) => void}[] = [];
	let time = 0;

	const many = ({geometry, material}: any, count: number): any => {
		const mesh = new THREE.InstancedMesh(geometry, material, count);

		mesh.frustumCulled = false;
		mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		ground.add(mesh);

		return mesh;
	};

	const addKoi = (): void => {
		const fish = life.koi.flatMap(pond => Array.from({length: pond.count}, (_, i) => ({pond, i})));
		const {geometry} = getThing('koi');
		const material = new THREE.MeshStandardNodeMaterial({roughness: 0.5, flatShading: true});
		const kind = (i: number): number[] => Koi[(fish[i].i + life.koi.indexOf(fish[i].pond) * 2) % Koi.length];
		const shared = geometry.clone();

		shared.setAttribute('base', new THREE.InstancedBufferAttribute(new Float32Array(fish.flatMap((_, i) => kind(i).slice(0, 3))), 3));
		shared.setAttribute('spots', new THREE.InstancedBufferAttribute(new Float32Array(fish.flatMap((_, i) => kind(i).slice(3))), 4));
		shared.setAttribute('phase', new THREE.InstancedBufferAttribute(new Float32Array(fish.map((_, i) => chance(i) * Around)), 1));

		// not `patch`, which is a word of the shader language
		const [spots, phase] = [attribute('spots', 'vec4'), attribute('phase', 'float')];
		const pattern = sin(positionLocal.z.mul(11).add(phase)).mul(cos(positionLocal.x.mul(16).add(phase.mul(1.7)).add(positionLocal.y.mul(20)))).mul(0.5).add(0.5);

		material.colorNode = mix(attribute('base', 'vec3'), spots.xyz, step(spots.w, pattern));

		const body = many({geometry: shared, material}, fish.length);
		const tail = many(getThing('koiTail'), fish.length);

		kinds.push({
			meshes: [body, tail], isNear: viewer => life.koi.some(({x, z}) => viewer.getDistance(x, z) < NearWater), move: (t, viewer, deltaTime) => {
				koiFood.until = Math.max(0, koiFood.until - deltaTime);
				fish.forEach(({pond: {x, y, z, hx, hz, round}, i}, index) => {
					const [a, b, c] = [1, 2, 3].map(k => chance(index * 7 + k));
					const isFed = Math.abs(koiFood.x - x) <= hx && Math.abs(koiFood.z - z) <= hz;
					const into = Math.max(0, KoiCome - Math.abs(koiFood.until - KoiCome)) / KoiCome;
					const comes = isFed ? Math.min(1, into * (1.6 + a)) : 0;
					// slow loops of their own, which never leave the basin
					const at = (s: number): number[] => {
						const [u, v] = [Math.sin(s * (0.11 + a * 0.05) + b * Around), Math.sin(s * (0.16 + b * 0.06) + c * Around)];

						const [px, pz] = [x + u * hx, z + v * hz * (round ? Math.sqrt(1 - u * u * 0.85) : 1)];

						return [px + (koiFood.x + Math.cos(index * 2.4 + s * 0.8) * 0.4 - px) * comes, pz + (koiFood.z + Math.sin(index * 2.4 + s * 0.8) * 0.3 - pz) * comes];
					};
					const [px, pz] = at(t + i * 9);
					const [nx, nz] = at(t + i * 9 + 0.4);
					const beat = Math.sin(t * 4 + index * 2);

					set(body, index, px, y + Math.sin(t * 0.5 + index) * 0.02, pz, Math.atan2(nx - px, nz - pz) + beat * 0.1, 0, 0, 0.75 + a * 0.4);
					setPart(tail, index, [0, 0, -KoiSize * 0.42], [0, -beat * 0.5, 0]);
				});
			}
		});
	};

	const addRiverFish = (): void => {
		const {line, y, schools} = life.fish;
		const mesh = many(getThing('riverFish'), schools.reduce((sum, school) => sum + school.count, 0));
		const long = Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]);
		const colors = [[0.74, 0.8, 0.82], [0.27, 0.32, 0.34], [0.55, 0.62, 0.64], [0.2, 0.3, 0.35]];

		schools.reduce((first, {count}) => {
			for (let i = 0; i < count; i++) {
				// one of them is a koi that got out
				mesh.setColorAt(first + i, new THREE.Color(...(first + i === 5 ? [0.85, 0.2, 0.027] : colors[i % 4])));
			}

			return first + count;
		}, 0);

		kinds.push({
			meshes: [mesh], isNear: viewer => viewer.getDistance((line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2) < NearWater, move: t => {
				let index = 0;

				schools.forEach(({count, speed, lane}, s) => {
					for (let i = 0; i < count; i++, index++) {
						const [a, b] = [chance(index * 3 + 1), chance(index * 3 + 2)];
						const along = (t * speed + s * long / 3 + (a - 0.5) * 2.4 + long) % long;
						const share = along / long;
						const aside = lane + (b - 0.5) * 1.2 + Math.sin(t * 0.2 + s) * 0.9;
						// comes and goes at the ends
						const shown = Math.min(1, Math.min(along, long - along) / 4);
						const leap = (t / (7 + a * 9) + b) % 1 * (7 + a * 9) / 0.75;
						const up = leap < 1 ? Math.sin(leap * Math.PI) * (0.3 + b * 0.25) : 0;

						set(mesh, index, line[0][0] + (line[1][0] - line[0][0]) * share + aside, y + up, line[0][1] + (line[1][1] - line[0][1]) * share,
							Math.atan2(line[1][0] - line[0][0], line[1][1] - line[0][1]) + Math.sin(t * 17 + index) * 0.2, leap < 1 ? -Math.cos(leap * Math.PI) * 0.7 : 0, 0,
							shown * (0.8 + a * 0.4) * (index === 5 ? 1.5 : 1));
					}
				});
			}
		});
	};

	const addSwans = (): void => {
		const {line, y, count} = life.swans;
		const mesh = many(getThing('swan'), count);

		kinds.push({
			meshes: [mesh], isNear: viewer => viewer.getDistance((line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2) < NearWater * 1.5, move: t => {
				for (let i = 0; i < count; i++) {
					const at = (s: number): number[] => {
						const share = 0.5 + 0.5 * Math.sin(s * 0.011 + i * 2.1);

						return [line[0][0] + (line[1][0] - line[0][0]) * share + Math.sin(s * 0.05 + i * 2) * 2.2, line[0][1] + (line[1][1] - line[0][1]) * share];
					};
					const [x, z] = at(t);
					const [nx, nz] = at(t + 1);
					// now and then the head goes under
					const dip = Math.max(0, Math.sin(t * 0.25 + i * 2.5) - 0.93) / 0.07;

					set(mesh, i, x, y + Math.sin(t + i) * 0.012, z, Math.atan2(nx - x, nz - z), Math.min(1, dip * 2) * 0.5);
				}
			}
		});
	};

	const addGeese = (): void => {
		const {line, count, hip} = life.geese;
		const [body, neck, legs] = [many(getThing('goose'), count), many(getThing('gooseNeck'), count), many(getThing('gooseLeg'), count * 2)];
		const round = planRound({line, speed: 0.3});

		kinds.push({
			meshes: [body, neck, legs], isNear: viewer => line.some(([x, z]) => viewer.getDistance(x, z) < NearWater), move: t => {
				for (let i = 0; i < count; i++) {
					const {x, y, z, turn, isWalking} = getPlace(round, t - i * 3.4);
					const aside = [0.25, -0.35, 0.45][i % 3];
					const pace = isWalking ? Math.sin(t * 9 + i) : 0;
					const peck = isWalking ? 0 : Math.max(0, Math.sin(t * 1.3 + i * 2) - 0.4) * 1.3;

					set(body, i, x + Math.cos(turn) * aside, y, z - Math.sin(turn) * aside, turn, 0, pace * 0.05);
					setPart(neck, i, [0, hip * 1.75, hip * 0.67], [peck * 1.9, 0, 0]);
					setPart(legs, i * 2, [-0.1, hip, 0], [pace * 0.5, 0, 0]);
					setPart(legs, i * 2 + 1, [0.1, hip, 0], [-pace * 0.5, 0, 0]);
				}
			}
		});
	};

	const addSparrows = (): void => {
		const {perches, count} = life.sparrows;
		const [body, wings] = [many(getThing('sparrow'), count), many(getThing('sparrowWing'), count * 2)];
		const Size = 0.16;
		const Stay = 15;

		kinds.push({
			meshes: [body, wings], isNear: viewer => viewer.isHour(Day) && viewer.getDistance(0, 85) < 80, move: t => {
				for (let i = 0; i < count; i++) {
					// every so often a few go on to another roof
					const flock = Math.floor(i / 4);
					const turns = t / Stay + chance(flock);
					const [n, into] = [Math.floor(turns), turns % 1 * Stay - (i % 4) * 0.12];
					const perch = (k: number): number[] => perches[(Math.floor(chance(flock * 31 + k) * perches.length) + i % 4 * 3) % perches.length];
					const [from, to] = [perch(n - 1), perch(n)];
					const away = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) + 0.01;
					const share = Math.min(1, Math.max(0, into * 6.5 / away));
					const ease = share * share * (3 - 2 * share);
					const isFlying = share > 0 && share < 1;
					const peck = isFlying ? 0 : Math.max(0, Math.sin(t * 3 + i)) * Math.max(0, Math.sin(t * 0.4 + i * 3)) * 0.35;

					set(body, i, from[0] + (to[0] - from[0]) * ease, from[1] + (to[1] - from[1]) * ease + Math.sin(Math.PI * share) * away * 0.35 * Number(isFlying) + 0.05,
						from[2] + (to[2] - from[2]) * ease, isFlying ? Math.atan2(to[0] - from[0], to[2] - from[2]) : chance(i + n * 5) * Around, isFlying ? -0.3 * Math.cos(Math.PI * share) : peck, 0, Size);

					const flap = isFlying ? Math.sin(t * 90 + i) * 0.9 : -1.1;

					setPart(wings, i * 2, [0, 0, 0], [0, 0, flap]);
					setPart(wings, i * 2 + 1, [0, 0, 0], [0, 0, -flap], -1);
				}
			}
		});
	};

	const addCat = (): void => {
		const [body, legs, tail] = [many(getThing('cat'), 1), many(getThing('catLeg'), 4), many(getThing('catTail'), 1)];
		const round = planRound({line: life.cat.line, speed: 0.8});

		kinds.push({
			meshes: [body, legs, tail], isNear: viewer => life.cat.line.some(([x, z]) => viewer.getDistance(x, z) < 45), move: (t, {me}) => {
				const {x, y, z, turn, isWalking} = getPlace(round, t);
				const looks = !isWalking && Math.hypot(me.x - x, me.z - z) < 4;
				const pace = isWalking ? t * 4 : 0;

				set(body, 0, x, y + Math.abs(Math.sin(pace)) * 0.03, z, looks ? Math.atan2(me.x - x, me.z - z) : turn);
				[[-0.09, 0.13], [0.09, 0.13], [-0.09, -0.13], [0.09, -0.13]].forEach(([lx, lz], i) => (
					setPart(legs, i, [lx, 0.07, lz], [isWalking ? Math.sin(pace + (i % 2 ? Math.PI : 0)) * 0.6 : 0, 0, 0])
				));
				setPart(tail, 0, [0, 0.35, -0.3], [-0.6, 0, Math.sin(t * 2) * 0.3]);
			}
		});
	};

	const addPetals = (): void => {
		const geometry = new THREE.PlaneGeometry(PetalSize, PetalSize * 1.4);
		const material = new THREE.MeshStandardNodeMaterial({color: 0xf3a3bd, side: THREE.DoubleSide, roughness: 1});

		material.emissiveNode = float(0.06);

		const mesh = many({geometry, material}, life.petals.length * PetalsPerTree);

		kinds.push({
			meshes: [mesh], isNear: viewer => life.petals.some(([x, , z]) => viewer.getDistance(x, z) < 50), move: t => {
				life.petals.forEach(([x, y, z, size, tall], tree) => {
					for (let i = 0; i < PetalsPerTree; i++) {
						const index = tree * PetalsPerTree + i;
						const [a, b, c] = [1, 2, 3].map(k => chance(index * 5 + k));
						const down = (t * 0.45 * (0.6 + 0.4 * a) + b * tall) % tall;

						set(mesh, index, x + (a - 0.5) * 3 * size + Math.sin(t * 0.9 + index) * 0.4 + down * 0.15, y + tall - down, z + (c - 0.5) * 3 * size + Math.cos(t * 0.7 + index * 1.3) * 0.25,
							t * 0.8 + index, t * 1.3 + index * 2, 0);
					}
				});
			}
		});
	};

	const addButterflies = (): void => {
		const {geometry} = getThing('butterfly');
		const material = new THREE.MeshStandardNodeMaterial({side: THREE.DoubleSide, roughness: 0.9});
		// half of it, folded over by the other half
		const mesh = many({geometry, material}, Butterflies);

		for (let i = 0; i < Butterflies; i++) {
			mesh.setColorAt(i, new THREE.Color(...ButterflyColors[i % 4]));
		}

		kinds.push({
			meshes: [mesh], isNear: viewer => viewer.isHour(Day) && life.flowers.some(([x, , z]) => viewer.getDistance(x, z) < 40), move: t => {
				for (let i = 0; i < Butterflies; i++) {
					const [x, y, z] = life.flowers[i % life.flowers.length];
					const s = t * (0.5 + chance(i) * 0.3) + i * 5;
					const at = (q: number): number[] => [x + Math.sin(q) * 1.6 + Math.sin(q * 2.7) * 0.5, z + Math.cos(q * 0.8) * 1.6 + Math.sin(q * 1.9) * 0.5];
					const [px, pz] = at(s);
					const [nx, nz] = at(s + 0.1);

					// the wings beat by getting narrower, as they do seen from above
					set(mesh, i, px, y + 0.7 + Math.sin(s * 3) * 0.35, pz, Math.atan2(nx - px, nz - pz), -0.2, 0, 1, 0.25 + 0.75 * Math.abs(Math.sin(t * 9 + i)));
				}
			}
		});
	};

	const addHawks = async (): Promise<void> => {
		const glb = joinPlain(await ModelLibrary.loadModel('hawk'));
		const model = await buildModel(glb);
		const named = (pattern: RegExp): any[] => model.children.filter((_: any, i: number) => pattern.test(glb.parts[i].node ?? '')).map((mesh: any) => many(mesh, life.hawks.length));
		const [bodies, lefts, rights] = [/^body/, /^wing/, /^pose/].map(named);

		kinds.push({
			meshes: [...bodies, ...lefts, ...rights], isNear: viewer => viewer.isHour(Day) && viewer.getDistance(64, 47) < FarBirds, move: t => {
				life.hawks.forEach(([x, y, z, radius, speed], i) => {
					const angle = t * speed + i * 2;
					const way = Math.sign(speed);

					set(bodies[0], i, x + Math.cos(angle) * radius, y + Math.sin(t * 0.12 + i) * 2.5, z + Math.sin(angle) * radius,
						Math.atan2(-Math.sin(angle) * way, Math.cos(angle) * way), 0, -0.35 * way);
					bodies.slice(1).forEach(mesh => mesh.setMatrixAt(i, object.matrix));

					const flap = Math.sin(t * 2.8 + i) * HawkTip * 0.35 + 0.05;

					lefts.forEach(mesh => setPart(mesh, i, [0, 0, 0], [0, 0, flap]));
					rights.forEach(mesh => setPart(mesh, i, [0, 0, 0], [0, 0, -flap]));
				});
			}
		});
	};

	const addDolphins = async (): Promise<void> => {
		const glb = joinPlain(await ModelLibrary.loadModel('dolphin'));
		const all = life.dolphins.flatMap(pod => Array.from({length: pod.count}, (_, i) => ({pod, i})));
		const meshes = (await buildModel(glb)).children.map((mesh: any) => many(mesh, all.length));

		kinds.push({
			meshes, isNear: viewer => life.dolphins.some(({x, z}) => viewer.getDistance(x, z) < FarBirds), move: t => {
				all.forEach(({pod: {x, z, radius, speed}, i}, index) => {
					const own = radius + (i % 2 ? 1 : -1) * 1.1;
					const angle = t * speed - Math.sign(speed) * i * 3.2 / radius;
					const way = Math.sign(speed);
					// one after another they leap; the others only show their backs
					const into = (t + index * DolphinLeap.every * 0.37) % (DolphinLeap.every * 2) / DolphinLeap.seconds;
					const leap = into < 1 ? Math.sin(into * Math.PI) : 0;
					const roll = Math.sin(t * (0.9 + chance(index) * 0.4) + index * 2);

					set(meshes[0], index, x + Math.cos(angle) * own, leap * DolphinLeap.height - 0.55 + Math.max(0, roll) * 0.42, z + Math.sin(angle) * own,
						Math.atan2(-Math.sin(angle) * way, Math.cos(angle) * way), into < 1 ? -Math.cos(into * Math.PI) * 0.8 : -Math.cos(t + index * 2) * 0.12);
					meshes.slice(1).forEach((mesh: any) => mesh.setMatrixAt(index, object.matrix));
				});
			}
		});
	};

	return {
		load: async (): Promise<void> => {
			[addKoi, addRiverFish, addSwans, addGeese, addSparrows, addCat, addPetals, addButterflies].forEach(add => add());
			await Promise.all([addHawks(), addDolphins()]);
		},
		update: (deltaTime, viewer): void => {
			time += deltaTime;

			for (const {meshes, isNear, move} of kinds) {
				const isShown = isNear(viewer);

				meshes.forEach(mesh => mesh.visible = isShown);

				if (isShown) {
					move(time, viewer, deltaTime);
					meshes.forEach(mesh => mesh.instanceMatrix.needsUpdate = true);
				}
			}
		}
	};
}
