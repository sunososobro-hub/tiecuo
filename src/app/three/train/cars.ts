import * as THREE from 'three/webgpu';
import {attribute, float, mix, positionLocal, select, step, texture, uniform, vec3, vec4} from 'three/tsl';
import ModelLibrary from "~/app/world/ModelLibrary";
import TrainLine from "~/app/world/train/TrainLine";
import parseGLB, {GLBGeometry, GLBImage, GLBPart} from "~/app/objects/models/parseGLB";
import {CarShape, joinParts, Lamps, splitBogie, splitCar} from "~/lib/scenery/trainCar";
import {TrainConfig} from "~/lib/scenery/train";
import {isPhone} from "~/app/three/engineChoice";
import type {ThreeContext} from "~/app/three/parts";

// The cars of the scenery train (#1327): the library's electric train, at its three levels, with an inside. Where they
// stand and how far their doors are open is world/train/TrainLine; what is drawn at once is lib/scenery/trainCar

const Folder = 'styles/modern/realistic/vehicles/rail/';
/** Meters from the camera to the nearest wall of a car within which it is drawn with its inside, and as the middle level. 估 */
const Reach = [40, 120];
const PhoneReach = [22, 80];
/** On the edge between two levels it does not go to and fro */
const Sticky = 1.15;
/** Meters from the middle of a wheel to the rail */
const WheelRadius = 0.43;
/** What the lamps of the ceiling give to the inside, as a share of each color, by day and night. 估 */
const Indoors = 0.34;

enum Level {Near, Mid, Far}
const Suffix = ['', '_mid', '_far'];

interface Look {
	solid: any;
	glass: any;
}

/** Of the cars that stand one way: the last one has its left side where the others have their right one */
interface Turned {
	/** Share of the way out of the wall and along it, of its left doors and of its right ones */
	left: any;
	right: any;
	/** 1 where its nose goes first */
	leads: any;
	outside: Look;
	inside: Look;
}

interface Body {
	meshes: any[];
}

function createGeometry({position, normal, uv, tone, look, index}: CarShape): any {
	const geometry = new THREE.BufferGeometry();

	for (const [name, array, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['tone', tone, 4], ['look', look, 4]] as const) {
		geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
	}

	geometry.setIndex(new THREE.BufferAttribute(index, 1));
	geometry.computeBoundingSphere();

	return geometry;
}

/** `doors` and `leads`: none for what has no doors and no lamps */
function createLook(ambient: number, doors: {left: any; right: any} | null, leads: any | null): Look {
	const tone = attribute('tone', 'vec4');
	const look = attribute('look', 'vec4');
	const solid = new THREE.MeshStandardNodeMaterial({metalness: 0});
	const glass = new THREE.MeshStandardNodeMaterial({metalness: 0, roughness: 0.08, transparent: true, depthWrite: false});

	if (doors) {
		// out of the wall is to the left on the left side: that is how the file tells the sides apart
		const share = mix(doors.right, doors.left, step(0, look.x));
		const moved = positionLocal.add(vec3(look.x.mul(share.x), 0, look.y.mul(share.y)));

		solid.positionNode = moved;
		glass.positionNode = moved;
	}

	solid.colorNode = vec4(tone.rgb, 1);
	solid.roughnessNode = look.z;
	const is = (lamp: number): any => look.w.sub(lamp).abs().lessThan(0.5);
	const light = select(is(Lamps.LampStrip), 0.9, ambient);
	solid.emissiveNode = tone.rgb.mul(leads ?
		select(is(Lamps.HeadLamp), leads.mul(3), select(is(Lamps.TailLamp), float(1).sub(leads).mul(4), light)) : light);
	glass.colorNode = tone;

	return {solid, glass};
}

async function createPicture(image: GLBImage, isColor: boolean): Promise<any> {
	const picture = new THREE.Texture(await createImageBitmap(new Blob([image.bytes as BlobPart], {type: image.type}), {
		premultiplyAlpha: 'none', colorSpaceConversion: 'none'
	}));

	picture.flipY = false;
	picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
	picture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
	picture.anisotropy = 4;
	picture.needsUpdate = true;

	return picture;
}

/** The seats and the floor: the same in every car and at both levels, so the first one's serve all */
const pictured: Map<string, Promise<any>> = new Map();

function getPictured({image, material}: GLBPart): Promise<any> {
	if (!pictured.has(material.name)) {
		pictured.set(material.name, (async (): Promise<any> => {
			const made = new THREE.MeshStandardNodeMaterial({metalness: 0, roughness: material.roughness});
			const color = image ? await createPicture(image, true) : null;
			const tone = attribute('tone', 'vec4');

			if (material.surface) {
				made.roughnessMap = await createPicture(material.surface, false);
			}

			if (material.normal) {
				made.normalMap = await createPicture(material.normal, false);
				made.normalScale.set(1, -1);
			}

			made.colorNode = color ? vec4(texture(color).rgb.mul(tone.rgb), 1) : vec4(tone.rgb, 1);
			made.emissiveNode = (color ? texture(color).rgb.mul(tone.rgb) : tone.rgb).mul(Indoors);

			return made;
		})());
	}

	return pictured.get(material.name);
}

/** The same thing in several places of the train. Numbers of the map are too large for those of an instance: they count from `at` */
class Copies {
	private mesh: any = null;

	public constructor(private readonly parent: any, private readonly most: number) {
	}

	public set(geometry: any, material: any): void {
		if (this.mesh) {
			if (this.mesh.geometry !== geometry) {
				this.mesh.geometry = geometry;
			}

			return;
		}

		this.mesh = new THREE.InstancedMesh(geometry, material, this.most);
		// over the whole length of the train
		this.mesh.frustumCulled = false;
		this.mesh.receiveShadow = true;
		this.parent.add(this.mesh);
	}

	public place(at: any, matrices: any[]): void {
		if (this.mesh) {
			this.mesh.position.copy(at);
			matrices.forEach((matrix, i) => this.mesh.setMatrixAt(i, matrix));
			this.mesh.instanceMatrix.needsUpdate = true;
			this.mesh.count = matrices.length;
		}
	}
}

export interface TrainCars {
	/** Somebody stands beside it and may get in: what is seen from the seat is fetched */
	expect(): void;
	update(isShown: boolean, isAboard: boolean): void;
}

export default function createCars(
	context: ThreeContext, train: TrainLine, toMap: (x: number, z: number) => {x: number; z: number}, scale: number
): TrainCars {
	const count = TrainConfig.cars;
	const group = new THREE.Group();
	const reach = isPhone() ? PhoneReach : Reach;
	const models: Map<string, GLBGeometry | null> = new Map();
	const bodies: Map<string, Body | null> = new Map();
	const shapes: Map<string, {solid: any; glass: any; pictured: [GLBPart, any][]}> = new Map();
	const plain = createLook(0, null, null).solid;
	const bright = createLook(Indoors, null, null).solid;

	const [straight, turned] = [0, 1].map((): Turned => {
		const [left, right, leads] = [uniform(new THREE.Vector2()), uniform(new THREE.Vector2()), uniform(0)];

		return {
			left, right, leads, outside: createLook(0, {left, right}, leads), inside: createLook(Indoors, null, null)
		};
	});

	group.visible = false;
	context.world.add(group);

	/** The file when it is there; asks for it the first time */
	const getModel = (name: string): GLBGeometry | null => {
		if (!models.has(name)) {
			models.set(name, null);
			ModelLibrary.loadRemote(`${Folder}${name}.glb`).then(data => {
				const model = parseGLB(data);

				if (name.startsWith('metro_head') && !name.includes('cabin')) {
					train.sockets = {...train.sockets, ...model.sockets};
				}

				models.set(name, model);
			}).catch(error => console.error('train car:', error));
		}

		return models.get(name);
	};

	const getShapes = (name: string): {solid: any; glass: any; pictured: [GLBPart, any][]} | null => {
		if (!shapes.has(name)) {
			const model = getModel(name);

			if (!model) {
				return null;
			}

			const {solid, glass, pictured: others} = splitCar(model);

			shapes.set(name, {
				solid: createGeometry(solid), glass: glass && createGeometry(glass),
				pictured: others.map(part => [part, createGeometry(joinParts(model, [part]))])
			});
		}

		return shapes.get(name);
	};

	const holders = Array.from({length: count}, () => {
		const holder = new THREE.Group();

		holder.scale.setScalar(scale);
		group.add(holder);

		return holder;
	});
	const isLast = (car: number): boolean => car === count - 1;
	const kindOf = (car: number): string => car === 0 || isLast(car) ? 'metro_head' : 'metro_middle';

	/** A car's outside or inside, once it is there and its shaders are made */
	const getBody = (car: number, name: string): Body | null => {
		const key = `${car} ${name}`;

		if (!bodies.has(key)) {
			const made = getShapes(name);

			if (!made) {
				return null;
			}

			bodies.set(key, null);
			const isInside = name.includes('cabin');
			const look = (isLast(car) ? turned : straight)[isInside ? 'inside' : 'outside'];

			(async (): Promise<void> => {
				const meshes = [
					new THREE.Mesh(made.solid, look.solid),
					...(made.glass ? [new THREE.Mesh(made.glass, look.glass)] : []),
					...await Promise.all(made.pictured.map(async ([part, geometry]) => new THREE.Mesh(geometry, await getPictured(part))))
				];

				meshes.forEach(mesh => mesh.receiveShadow = true);
				meshes[0].castShadow = !isInside && !name.endsWith('_far');

				for (const mesh of meshes) {
					await context.warmup.prepare(mesh);
					mesh.visible = false;
					holders[car].add(mesh);
				}

				bodies.set(key, {meshes});
			})().catch(error => console.error('train car:', error));
		}

		return bodies.get(key);
	};

	const levels: Level[] = holders.map(() => Level.Far);
	const shown: Set<any>[] = holders.map(() => new Set());

	/** Meters from the camera to the nearest wall of a car */
	const getGap = (car: number, {x, y, z, heading}: {x: number; y: number; z: number; heading: number}): number => {
		const {camera, world} = context;
		const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
		const at = toMap(x, z);
		const [dx, dy, dz] = [(eye.x - world.position.x - at.x) / scale, eye.y / scale - y, (eye.z - world.position.z - at.z) / scale];
		const along = Math.abs(dx * Math.sin(heading) + dz * Math.cos(heading)) - TrainConfig.length / 2;
		const across = Math.abs(dx * Math.cos(heading) - dz * Math.sin(heading)) - TrainConfig.width / 2;

		return Math.hypot(Math.max(0, along), Math.max(0, across), Math.max(0, dy - 4)) / context.quality.level.houseReach;
	};

	/** The best there is of a car: what is wanted, or else what has come already */
	const showCar = (car: number, level: Level, isOwn: boolean): void => {
		const kind = kindOf(car);
		const cabinOf = (near: boolean): string => `${kind}_cabin${near && kind === 'metro_head' ? '' : '_mid'}`;
		const far = getBody(car, kind + Suffix[Level.Far]);
		let parts = far ? [far] : [];

		if (level !== Level.Far) {
			const mid = getBody(car, kind + Suffix[Level.Mid]);
			// one looks in at its open doors, if not through its windows
			const inside = train.doors.isShut ? null : getBody(car, cabinOf(false));
			parts = mid ? [mid, ...(inside ? [inside] : [])] : parts;
		}

		if (level === Level.Near) {
			const outside = getBody(car, kind);
			const rough = getBody(car, cabinOf(false));
			const inside = (isOwn && getBody(car, cabinOf(true))) || rough;

			// the glass of the near one is clear: not without its inside
			parts = outside && inside ? [outside, inside] : parts;
		}

		const meshes = new Set(parts.flatMap(part => part.meshes));

		shown[car].forEach(mesh => !meshes.has(mesh) && (mesh.visible = false));
		meshes.forEach((mesh: any) => mesh.visible = true);
		shown[car] = meshes;
	};

	const bogies = {frames: new Copies(group, count * 2), axles: new Copies(group, count * 4)};
	const gangway = ['half_f', 'half_r', 'sleeve'].map(name => ({name, copies: new Copies(group, count - 1), shape: null as any}));
	const bogieShapes: Map<string, {frame: any; axle: any; axles: number[][]}> = new Map();

	const getBogie = (level: Level): {frame: any; axle: any; axles: number[][]} | null => {
		const name = `metro_head${Suffix[level]}`;

		if (!bogieShapes.has(name) && getModel(name)) {
			const {frame, axle, axles} = splitBogie(getModel(name));

			bogieShapes.set(name, {frame: createGeometry(frame), axle: axle && createGeometry(axle), axles});
		}

		return bogieShapes.get(name) ?? null;
	};

	return {
		expect: (): void => {
			getModel('metro_head_cabin');
		},
		update(isShown: boolean, isAboard: boolean): void {
			group.visible = isShown;

			if (!isShown) {
				return;
			}

			const {out, along} = train.doors.leaf;
			const side = train.doors.side;
			const open = (uniformOf: any, isOpen: boolean): void => uniformOf.value.set(isOpen ? out : 0, isOpen ? along : 0);

			open(straight.left, side === 1);
			open(straight.right, side === -1);
			open(turned.left, side === -1);
			open(turned.right, side === 1);
			straight.leads.value = train.facing > 0 ? 1 : 0;
			turned.leads.value = train.facing > 0 ? 0 : 1;

			const places = holders.map((_, car) => train.placeBody(car));
			const gaps = places.map((at, car) => getGap(car, at));
			// the one whose inside one sees all round
			const own = isAboard ? gaps.indexOf(Math.min(...gaps)) : -1;

			places.forEach((at, car) => {
				const map = toMap(at.x, at.z);
				const holder = holders[car];

				holder.position.set(map.x, at.y * scale, map.z);
				holder.rotation.set(isLast(car) ? -at.pitch : at.pitch, at.heading + (isLast(car) ? Math.PI : 0), 0, 'YXZ');
				const found = reach.findIndex((most, i) => gaps[car] < most * (levels[car] <= i ? Sticky : 1));
				levels[car] = found < 0 ? Level.Far : found;
				showCar(car, levels[car], car === own);
			});

			// what goes with two cars, or turns under them
			const root = holders[0].position;
			const turn = (heading: number, pitch: number): any => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, heading, 0, 'YXZ'));
			const poses = places.map(at => {
				const map = toMap(at.x, at.z);

				return new THREE.Matrix4().compose(
					new THREE.Vector3(map.x - root.x, at.y * scale - root.y, map.z - root.z), turn(at.heading, at.pitch), new THREE.Vector3(scale, scale, scale)
				);
			});
			const moved = (pose: any, x: number, y: number, z: number): any => pose.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
			const closest = Math.min(...levels) as Level;
			const bogie = getBogie(closest) ?? getBogie(Level.Far);
			// not before there is something on them
			const isThere = shown.every(({size}) => size > 0);

			if (bogie && isThere) {
				const frames = places.flatMap((at, car) => at.bogies.map((heading, i) =>
					moved(poses[car], 0, 0, (i ? -1 : 1) * TrainConfig.spacing / 2).multiply(new THREE.Matrix4().makeRotationY(heading - at.heading))));
				const roll = new THREE.Matrix4().makeRotationX(train.state.distance / WheelRadius % (2 * Math.PI));

				bogies.frames.set(bogie.frame, plain);
				bogies.frames.place(root, frames);

				if (bogie.axle) {
					bogies.axles.set(bogie.axle, plain);
				}

				bogies.axles.place(root, bogie.axles.flatMap(([x, y, z]) => frames.map(frame => moved(frame, x, y, z).multiply(roll))));
			}

			const passage = closest === Level.Far || !isThere ? null : getModel('metro_gangway');

			gangway.forEach(({name, copies}, i) => {
				if (passage) {
					gangway[i].shape ??= createGeometry(joinParts(passage, passage.parts.filter(({node}) => node === name)));
					copies.set(gangway[i].shape, bright);
				}

				const half = (TrainConfig.length + TrainConfig.coupling) / 2;

				copies.place(root, !passage ? [] : poses.slice(1).map((behind, car) => {
					const [a, b] = [moved(poses[car], 0, 0, -half), moved(behind, 0, 0, half)];

					if (name !== 'sleeve') {
						return name === 'half_f' ? a : b;
					}

					const [from, to] = [a, b].map(pose => {
						const [position, rotation, size] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
						pose.decompose(position, rotation, size);

						return {position, rotation, size};
					});

					return new THREE.Matrix4().compose(from.position.lerp(to.position, 0.5), from.rotation.slerp(to.rotation, 0.5), from.size);
				}));
			});
		}
	};
}
