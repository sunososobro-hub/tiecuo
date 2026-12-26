import * as THREE from 'three/webgpu';
import {ThreeContext, ThreePart} from "~/app/three/parts";
import StreetSystem, {CarView} from "~/app/systems/StreetSystem";
import {Axle, CarKinds} from "~/lib/game/cars";
import {Vehicle} from "~/lib/game/traffic";
import loadCarModel, {CarLevel} from "~/app/world/street/carModels";
import {
	CarPictures, CarStride, createCarGeometries, createCarPictures, createGlassMaterial, createSolidMaterial
} from "~/app/three/carMaterials";
import {isPhone} from "~/app/three/engineChoice";

/** 估：離車身這麼近才用近景、中景，公尺。近景一台六萬面 */
const NearMeters = 14;
const MidMeters = 55;
const PhoneNearMeters = 6;
const PhoneMidMeters = 25;
/** A car on the edge between two levels does not go to and fro */
const Stickiness = 1.15;
/** Cars this far outside the view are still there: their shadows reach into it */
const ViewMargin = 15;
/** The near version of a car takes 50 MB on the graphics card: it goes when nobody has stood beside one for this long */
const KeepSeconds = 20;
const LoadsAtOnce = 2;
/** Milliseconds */
const RetryAfter = 30000;

const Up = new THREE.Vector3(0, 1, 0);
const LargestCount = 256;

/** One body or wheel at one level, for all cars that show it */
class Piece {
	public readonly numbers = new Float32Array(LargestCount * CarStride);
	public count: number = 0;
	public idle: number = 0;
	private buffer: any = null;
	private meshes: any[] = [];
	private pictures: CarPictures = null;

	public constructor(public readonly name: string, public readonly level: CarLevel) {
	}

	public get isLoaded(): boolean {
		return this.meshes.length > 0;
	}

	public async load(context: ThreeContext, glass: any, parent: any): Promise<void> {
		const model = await loadCarModel(this.name, this.level);
		const pictures = await createCarPictures(model, isPhone() ? 1024 : 2048);

		this.pictures = pictures;
		this.buffer = new THREE.InstancedInterleavedBuffer(this.numbers, CarStride, 1);
		this.buffer.setUsage(THREE.DynamicDrawUsage);

		const geometries = createCarGeometries(model, this.buffer);

		this.meshes = [new THREE.Mesh(geometries.solid, createSolidMaterial(context, pictures))];
		this.meshes[0].castShadow = this.meshes[0].receiveShadow = true;

		if (geometries.glass) {
			this.meshes.push(new THREE.Mesh(geometries.glass, glass));
		}

		for (const mesh of this.meshes) {
			mesh.frustumCulled = false;
			mesh.visible = false;
			parent.add(mesh);
		}
	}

	public add(place: any, size: number, turned: any, paint: any, isDriven: boolean, accent: any): void {
		if (this.count === LargestCount) {
			return;
		}

		this.numbers.set([
			place.x, place.y, place.z, size, turned.x, turned.y, turned.z, turned.w,
			paint.r, paint.g, paint.b, isDriven ? 1 : 0, accent.r, accent.g, accent.b
		], this.count++ * CarStride);
	}

	public show(): void {
		for (const mesh of this.meshes) {
			mesh.visible = this.count > 0;
			mesh.geometry.instanceCount = this.count;
		}

		if (this.count > 0) {
			this.buffer.clearUpdateRanges();
			this.buffer.addUpdateRange(0, this.count * CarStride);
			this.buffer.needsUpdate = true;
		}
	}

	public dispose(): void {
		for (const mesh of this.meshes) {
			mesh.removeFromParent();
			mesh.geometry.dispose();
		}

		// the glass is everybody's
		this.meshes[0]?.material.dispose();
		Object.values(this.pictures ?? {}).forEach(picture => {
			picture.dispose();
			picture.image.close();
		});
		this.meshes = [];
	}
}

/**
 * The cars of StreetSystem (#261): bodies of the library in their own paint, three levels by distance, wheels that turn.
 * 自己寫 batch：partmoor 的 batch 只放不會動的東西，這裡每格都在動，每輛有自己的漆色和輪子角度
 */
class Cars implements ThreePart {
	private readonly group: any = new THREE.Group();
	private readonly glass: any;
	private readonly pieces: Map<string, Piece> = new Map();
	private readonly wanted: Set<Piece> = new Set();
	private loads: number = 0;
	private levels: WeakMap<Vehicle, CarLevel> = new WeakMap();
	private readonly paints: any[][][] = CarKinds.map(({paints}) => paints.map(paint =>
		[paint[0], paint[1] ?? 0].map(hex => new THREE.Color(hex))
	));
	private readonly limits: number[] = isPhone() ? [PhoneNearMeters, PhoneMidMeters] : [NearMeters, MidMeters];

	public constructor(private readonly context: ThreeContext) {
		this.glass = createGlassMaterial(context);
		context.world.add(this.group);
	}

	public update(deltaTime: number): void {
		const street = this.context.systemManager.getSystem(StreetSystem);
		const {cars} = street;

		for (const piece of this.pieces.values()) {
			piece.count = 0;
		}

		if (cars.length > 0) {
			// Graphics cards count in floats: near the cars is near enough to zero
			this.group.position.set(Math.round(cars[0].x), 0, Math.round(cars[0].z));
		}

		for (const view of cars) {
			this.addCar(view, street.isTraffic);
		}

		for (const [key, piece] of this.pieces) {
			piece.show();
			piece.idle = piece.count > 0 ? 0 : piece.idle + deltaTime;

			if (piece.level === CarLevel.Near && piece.isLoaded && piece.idle > KeepSeconds) {
				piece.dispose();
				this.pieces.delete(key);
			}
		}

		this.loadNext();
	}

	private addCar({car, x, y, z, heading, pitch, roll, scale}: CarView, isDriven: boolean): void {
		const {camera, world} = this.context;
		const {body, front, rear, length} = CarKinds[car.kind];
		const reach = length / 2 * scale;
		const inView = new THREE.Vector3(x + world.position.x, y, z + world.position.z).applyMatrix4(camera.matrixWorldInverse);
		const [across, along] = [1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]];
		const outside = reach + ViewMargin * scale;

		if (
			inView.z > outside ||
			Math.abs(inView.x) > -inView.z * across + outside * Math.hypot(1, across) ||
			Math.abs(inView.y) > -inView.z * along + outside * Math.hypot(1, along)
		) {
			return;
		}

		const level = this.getLevel(car, Math.max(0, inView.length() - reach) / scale);
		const place = new THREE.Vector3(x - this.group.position.x, y, z - this.group.position.z);
		const turned = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, heading, roll, 'YXZ'));
		const [paint, accent] = this.paints[car.kind][car.paint];

		this.getPiece(body, level)?.add(place, scale, turned, paint, isDriven, accent);

		for (const {wheel, at, size = 1} of [front, rear] as Axle[]) {
			const piece = this.getPiece(wheel, level);

			for (const side of piece ? [1, -1] : []) {
				const spot = new THREE.Vector3(at[0] * side, at[1], at[2]).multiplyScalar(scale).applyQuaternion(turned).add(place);
				// It rolls over the road without slipping; the ones on the right are turned half round
				const spin = car.s / at[1] % (2 * Math.PI);
				const wheelTurn = turned.clone()
					.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), spin))
					.multiply(new THREE.Quaternion().setFromAxisAngle(Up, side > 0 ? 0 : Math.PI));

				piece.add(spot, scale * size, wheelTurn, paint, isDriven, accent);
			}
		}
	}

	private getLevel(car: Vehicle, distance: number): CarLevel {
		const before = this.levels.get(car) ?? CarLevel.Far;
		const level = this.limits.findIndex((limit, i) => distance < limit * (before <= i ? Stickiness : 1));
		const chosen = level === -1 ? CarLevel.Far : level;

		this.levels.set(car, chosen);

		return chosen;
	}

	/** At this level, or until that has arrived the best there is */
	private getPiece(name: string, level: CarLevel): Piece {
		const far = this.ask(name, CarLevel.Far);
		const best = level === CarLevel.Far || !far.isLoaded ? far : this.ask(name, level);

		return [best, this.pieces.get(name + CarLevel.Mid), far].find(piece => piece?.isLoaded);
	}

	private ask(name: string, level: CarLevel): Piece {
		const key = name + level;
		let piece = this.pieces.get(key);

		if (!piece) {
			piece = new Piece(name, level);
			this.pieces.set(key, piece);
			this.wanted.add(piece);
		}

		return piece;
	}

	private loadNext(): void {
		for (const piece of this.wanted) {
			if (this.loads === LoadsAtOnce) {
				return;
			}

			++this.loads;
			this.wanted.delete(piece);
			piece.load(this.context, this.glass, this.group)
				.catch(e => {
					console.warn(`No ${piece.name} at level ${piece.level}`, e);
					setTimeout(() => this.wanted.add(piece), RetryAfter);
				})
				.finally(() => --this.loads);
		}
	}
}

export default (context: ThreeContext): ThreePart => new Cars(context);
