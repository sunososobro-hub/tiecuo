import * as THREE from 'three/webgpu';
import {attribute, cameraViewMatrix, float, Fn, positionGeometry, sin, smoothstep, uniform, uv, varying, vec3, vec4} from 'three/tsl';
import {ThreeContext, ThreePart} from "~/app/three/parts";
import RideSystem, {DriveEffect} from "~/app/systems/RideSystem";
import ControlsSystem from "~/app/systems/ControlsSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import GenericInstancedObject from "~/app/objects/GenericInstancedObject";
import {createSolidGeometry, createSolidMaterial} from "~/app/three/tiltedScooters";
import {knock, Knocked, stepKnocked} from "~/lib/game/knocked";

// What driving leaves in the air and on the road (#529): sparks, chips, tyre smoke, rubber, cones that fly, the rush at the rim.
// 自己寫 particles：partmoor 的 `particles` 用 ShaderMaterial，WebGPU 畫不出來

const MaxSparks = 160;
const MaxSmoke = 48;
const MaxMarks = 360;
const MaxKnocked = 24;
const Gravity = 9.81;
/** 估：seconds rubber stays as black as it was, then as long again to fade */
const MarkStays = 25;
const MarkLift = 0.05;
/** The rim is clear below this share of full speed */
const RushFrom = 0.25;

interface Bit {
	x: number;
	y: number;
	z: number;
	vx: number;
	vy: number;
	vz: number;
	size: number;
	age: number;
	life: number;
	scale: number;
	isChip: boolean;
}

const spread = (much: number): number => (Math.random() - 0.5) * 2 * much;

/** Little squares that all face the camera, each with its own strength */
class Squares {
	public readonly mesh: any;
	private readonly strength: any;

	public constructor(context: ThreeContext, holder: any, private readonly most: number, create: (strength: any) => any) {
		const geometry = new THREE.PlaneGeometry(1, 1);

		this.strength = new THREE.InstancedBufferAttribute(new Float32Array(most), 1);
		this.strength.setUsage(THREE.DynamicDrawUsage);
		geometry.setAttribute('strength', this.strength);
		this.mesh = new THREE.InstancedMesh(geometry, create(varying(attribute('strength', 'float'))), most);
		this.mesh.frustumCulled = false;
		this.mesh.count = 0;
		context.warmup.prepare(this.mesh).then(() => holder.add(this.mesh));
	}

	public put(count: number, set: (i: number, matrix: any) => number): void {
		this.mesh.count = Math.min(this.most, count);

		if (count === 0) {
			return;
		}

		const matrix = new THREE.Matrix4();

		for (let i = 0; i < this.mesh.count; i++) {
			this.strength.array[i] = set(i, matrix);
			this.mesh.setMatrixAt(i, matrix);
		}

		this.strength.needsUpdate = true;
		this.mesh.instanceMatrix.needsUpdate = true;
	}
}

/** Stripes of rubber: a ring of quads, the oldest makes room */
class Marks {
	private readonly position = new Float32Array(MaxMarks * 12);
	private readonly strength = new Float32Array(MaxMarks * 4);
	private readonly born = new Float32Array(MaxMarks).fill(-Infinity);
	private readonly geometry: any = new THREE.BufferGeometry();
	private readonly mesh: any;
	private next: number = 0;
	private time: number = 0;
	private wait: number = 0;
	/** The last edge of each wheel */
	private readonly edges: Map<number, number[]> = new Map();
	private hasOrigin: boolean = false;

	public constructor(context: ThreeContext) {
		const index: number[] = [];

		for (let i = 0; i < MaxMarks; i++) {
			index.push(...[0, 1, 2, 2, 1, 3].map(k => i * 4 + k));
		}

		this.geometry.setIndex(index);
		this.geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
		this.geometry.setAttribute('strength', new THREE.BufferAttribute(this.strength, 1));

		const material = new THREE.MeshBasicNodeMaterial({
			color: 0x0a0a0b, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
		});

		material.opacityNode = varying(attribute('strength', 'float'));
		this.mesh = new THREE.Mesh(this.geometry, material);
		this.mesh.frustumCulled = false;
		this.mesh.visible = false;
		context.warmup.prepare(this.mesh).then(() => context.world.add(this.mesh));
	}

	public add({x, y, z, scale, wheel, isNew, heading, width}: Extract<DriveEffect, {kind: 'mark'}>): void {
		if (!this.hasOrigin || Math.hypot(x - this.mesh.position.x, z - this.mesh.position.z) > 1500) {
			// graphics cards count in floats: a new place, and the old stripes are far behind
			this.strength.fill(0);
			this.born.fill(-Infinity);
			this.edges.clear();
			this.mesh.position.set(Math.round(x), 0, Math.round(z));
			this.hasOrigin = true;
		}

		const [aside, ahead] = [Math.cos(heading) * width / 2 * scale, -Math.sin(heading) * width / 2 * scale];
		const [lx, ly, lz] = [x - this.mesh.position.x, y + MarkLift * scale, z - this.mesh.position.z];
		const edge = [lx + aside, ly, lz + ahead, lx - aside, ly, lz - ahead];
		const last = this.edges.get(wheel);

		if (last && !isNew) {
			this.position.set([...last, ...edge], this.next * 12);
			this.born[this.next] = this.time;
			this.next = (this.next + 1) % MaxMarks;
			this.geometry.attributes.position.needsUpdate = true;
			this.wait = 0;
		}

		this.edges.set(wheel, edge);
	}

	/** Its stripe ends there: the next one of this wheel starts anew */
	public lift(wheel: number): void {
		this.edges.delete(wheel);
	}

	public update(seconds: number): void {
		this.time += seconds;
		this.wait -= seconds;

		if (this.wait > 0) {
			return;
		}

		// fading is slow: a few times a second is enough
		this.wait = 0.25;
		let isAny = false;

		for (let i = 0; i < MaxMarks; i++) {
			const left = Math.max(0, Math.min(1, 2 - (this.time - this.born[i]) / MarkStays));

			this.strength.fill(left * 0.55, i * 4, i * 4 + 4);
			isAny ||= left > 0;
		}

		this.mesh.visible = isAny;
		this.geometry.attributes.strength.needsUpdate = true;
	}
}

/** Lines that shoot outwards at the rim of the picture. Drawn over it, not made out of it: phones choke on a copy of the picture (#566) */
function createRush(context: ThreeContext): {mesh: any; amount: any; run: any; shape: any} {
	const amount = uniform(0);
	const run = uniform(0);
	const shape = uniform(new THREE.Vector2(1, 1));
	const material = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, depthTest: false, fog: false});

	material.vertexNode = vec4(positionGeometry.xy, 0, 1);

	const place = varying(positionGeometry.xy).mul(shape);
	const far = place.length();
	// a few hundred lines around, each with a length and a pace of its own
	const angle = place.y.atan(place.x).mul(48);
	const line = angle.floor();
	const chance = sin(line.mul(12.9898)).mul(43758.5453).fract();
	const across = angle.fract().sub(0.5).abs().mul(2).oneMinus();
	const along = far.mul(chance.mul(0.8).add(0.7)).sub(run.mul(chance.mul(0.6).add(0.7))).add(chance.mul(7)).fract();
	const streak = smoothstep(float(0.45), float(1), along).mul(smoothstep(float(0), float(0.8), across)).mul(chance.greaterThan(0.45).select(1, 0));

	// light like the air above the horizon, dark like the road below it
	material.colorNode = Fn(() => vec4(context.sky.horizon.mul(place.y.greaterThan(-0.1).select(0.8, 0.45)).max(vec3(0.004)), 1))();
	material.opacityNode = streak.mul(smoothstep(float(0.62), float(1.15), far)).mul(amount);

	const mesh = new THREE.Mesh(new THREE.RingGeometry(0.42, 3, 32, 1), material);

	mesh.frustumCulled = false;
	mesh.renderOrder = 1000;
	mesh.visible = false;
	context.warmup.prepare(mesh).then(() => context.scene.add(mesh));

	return {mesh, amount, run, shape};
}

export default function createDriveEffects(context: ThreeContext): ThreePart {
	const holder = new THREE.Group();
	const marks = new Marks(context);
	const rush = createRush(context);
	const round = (): any => uv().sub(0.5).length().mul(2).oneMinus().clamp(0, 1);
	const sparks = new Squares(context, holder, MaxSparks, strength => {
		const material = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false});

		material.colorNode = vec4(vec3(5, 2.1, 0.5).mul(strength), 1);
		material.opacityNode = round().mul(2).clamp(0, 1).mul(strength);

		return material;
	});
	const chips = new Squares(context, holder, MaxSparks, () => new THREE.MeshLambertNodeMaterial({color: 0x24262a, side: THREE.DoubleSide}));
	const smoke = new Squares(context, holder, MaxSmoke, strength => {
		const material = new THREE.MeshLambertNodeMaterial({color: 0xb8b4ae, transparent: true, depthWrite: false});

		// lit from above, whichever way it faces
		material.normalNode = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
		material.opacityNode = round().mul(round()).mul(strength);

		return material;
	});
	const solid: Map<string, {geometry: any; material: any}> = new Map();
	const knocked: {thing: Knocked; mesh: any}[] = [];
	let bits: Bit[] = [];
	let puffs: Bit[] = [];

	context.world.add(holder);

	const addBits = ({x, y, z, scale, count, vx, vz}: Extract<DriveEffect, {count: number}>, isChip: boolean): void => {
		for (let i = 0; i < count; i++) {
			const much = isChip ? 2.6 : 2.2;

			bits.push({
				x, y, z, scale, isChip, vx: vx * Math.random() + spread(much), vz: vz * Math.random() + spread(much), vy: Math.random() * (isChip ? 3.8 : 3),
				size: isChip ? 0.03 + Math.random() * 0.08 : 0.012 + Math.random() * 0.014, age: 0, life: isChip ? 1.6 : 0.25 + Math.random() * 0.45
			});
		}
	};

	const addKnocked = ({name, x, y, z, scale, way, speed, heading, size}: Extract<DriveEffect, {kind: 'knocked'}>): void => {
		const object = context.systemManager.getSystem(SceneSystem).objects.instancedObjects.get(name);

		if (!(object instanceof GenericInstancedObject)) {
			return;
		}

		if (!solid.has(name)) {
			solid.set(name, {geometry: createSolidGeometry(object), material: createSolidMaterial(context, object.picture)});
		}

		const {geometry, material} = solid.get(name);
		const {min, max} = object.model.boundingBox;
		const [tall, wide] = [(max.y - min.y) / 2 * size / scale, Math.min(max.x - min.x, max.z - min.z) / 2 * size / scale];
		const mesh = new THREE.Mesh(geometry, material);
		// turned about its middle, not about its foot
		const pivot = new THREE.Group();

		mesh.position.set(0, -(min.y + max.y) / 2, 0);
		mesh.castShadow = mesh.receiveShadow = true;
		pivot.scale.setScalar(size);
		pivot.add(mesh);
		holder.add(pivot);
		knocked.push({mesh: pivot, thing: knock({x, y: y + tall * scale, z, heading, tall, wide, scale}, way, speed, Math.random())});

		if (knocked.length > MaxKnocked) {
			knocked.shift().mesh.removeFromParent();
		}
	};

	const step = (bit: Bit, seconds: number, gravity: number, drag: number): void => {
		const slow = Math.exp(-drag * seconds);

		bit.age += seconds;
		bit.vx *= slow;
		bit.vz *= slow;
		bit.vy = bit.vy * slow - gravity * seconds;
		bit.x += bit.vx * bit.scale * seconds;
		bit.y += bit.vy * bit.scale * seconds;
		bit.z += bit.vz * bit.scale * seconds;
	};

	const axis = new THREE.Vector3();
	const turn = new THREE.Quaternion();
	const upright = new THREE.Vector3(0, 1, 0);
	const [toEye, side, way, at] = Array.from({length: 4}, () => new THREE.Vector3());

	return {
		update(frameTime: number): void {
			const {systemManager, camera, pivot} = context;
			const controls = systemManager.getSystem(ControlsSystem);
			const heights = systemManager.getSystem(TerrainSystem).terrainHeightProvider;
			const getGround = (x: number, z: number): number | null => heights.getHeightGlobalInterpolated(x, z, true);
			const seconds = Math.min(0.05, frameTime);

			for (const effect of systemManager.getSystem(RideSystem).effects.splice(0)) {
				if (effect.kind === 'mark') {
					if (context.isSoft?.(effect.x, effect.z)) {
						marks.lift(effect.wheel);
					} else {
						marks.add(effect);
					}
				} else if (effect.kind === 'smoke') {
					puffs.push({
						...effect, y: effect.y + 0.15 * effect.scale, vx: spread(0.5), vy: 0.5 + Math.random() * 0.4, vz: spread(0.5),
						size: 0.45 + Math.random() * 0.3, age: 0, life: 0.8 + Math.random() * 0.6, isChip: false
					});
				} else if (effect.kind === 'knocked') {
					addKnocked(effect);
				} else {
					addBits(effect, effect.kind === 'chips');
				}
			}

			marks.update(seconds);

			// ---- in the air
			const [eyeX, eyeZ] = [camera.position.x + pivot.x, camera.position.z + pivot.y];
			const [originX, originZ] = [Math.round(eyeX), Math.round(eyeZ)];

			holder.position.set(originX, 0, originZ);
			bits = bits.filter(({age, life}) => age < life).slice(-MaxSparks);
			puffs = puffs.filter(({age, life}) => age < life).slice(-MaxSmoke);

			for (const bit of bits) {
				step(bit, seconds, Gravity, 0.6);
				const ground = getGround(bit.x, bit.z);

				if (ground !== null && bit.y < ground + 0.03) {
					bit.y = ground + 0.03;
					bit.vy *= -0.35;
					bit.vx *= 0.6;
					bit.vz *= 0.6;
				}
			}

			puffs.forEach(puff => step(puff, seconds, 0, 1.2));

			const face = (matrix: any, bit: Bit, size: number, long: number): void => {
				at.set(bit.x - originX, bit.y, bit.z - originZ);
				toEye.set(eyeX - bit.x, camera.position.y - bit.y, eyeZ - bit.z).normalize();
				// drawn out along its way
				way.set(bit.vx, bit.vy, bit.vz);
				way.addScaledVector(toEye, -way.dot(toEye));

				if (long === 1 || way.lengthSq() < 0.01) {
					way.copy(upright).addScaledVector(toEye, -toEye.y);
				}

				way.normalize();
				side.crossVectors(way, toEye);
				matrix.makeBasis(side, way, toEye)
					.scale(axis.set(size * bit.scale, size * long * bit.scale, 1)).setPosition(at);
			};

			const shining = bits.filter(({isChip}) => !isChip);
			const flying = bits.filter(({isChip}) => isChip);

			sparks.put(shining.length, (i, matrix) => {
				const bit = shining[i];
				face(matrix, bit, bit.size, 3 + Math.hypot(bit.vx, bit.vy, bit.vz) * 1.6);

				return 1 - bit.age / bit.life;
			});
			chips.put(flying.length, (i, matrix) => {
				const bit = flying[i];
				turn.setFromAxisAngle(axis.set(Math.sin(i * 7), Math.cos(i * 5), Math.sin(i * 3)).normalize(), bit.age * (9 + i % 7));
				matrix.compose(at.set(bit.x - originX, bit.y, bit.z - originZ), turn, axis.setScalar(bit.size * bit.scale * Math.min(1, (bit.life - bit.age) * 4)));

				return 1;
			});
			smoke.put(puffs.length, (i, matrix) => {
				const puff = puffs[i];
				const share = puff.age / puff.life;
				face(matrix, puff, puff.size * (1 + share * 2.4), 1);

				return 0.32 * (1 - share) * Math.min(1, share * 6);
			});

			// ---- things that fly
			for (const {thing, mesh} of knocked) {
				stepKnocked(thing, seconds, getGround);
				mesh.position.set(thing.x - originX, thing.y, thing.z - originZ);
				mesh.quaternion.setFromAxisAngle(axis.set(Math.cos(thing.way), 0, -Math.sin(thing.way)), thing.tumble)
					.multiply(turn.setFromAxisAngle(upright, thing.heading));
			}

			// ---- the rush of speed
			const amount = THREE.MathUtils.clamp((controls.rush - RushFrom) / (1 - RushFrom), 0, 1);

			rush.mesh.visible = amount > 0.01;
			rush.amount.value = amount * 0.3;
			rush.run.value = (rush.run.value + seconds * (1.5 + amount * 2.5)) % 1000;
			// 1 at the nearer edges of the picture, more in the corners
			const {aspect} = camera;
			rush.shape.value.set(Math.min(1, aspect) ** 0.5, Math.min(1, 1 / aspect) ** 0.5);
		}
	};
}
