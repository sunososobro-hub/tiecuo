import * as THREE from 'three/webgpu';
import {allowAlike} from "~/app/three/drawAlike";
import letGo from "~/app/three/letGo";
import {ThreeContext, ThreePart} from "~/app/three/parts";
import StreetSystem, {CarView} from "~/app/systems/StreetSystem";
import {CarKinds} from "~/lib/game/cars";
import {Vehicle} from "~/lib/game/traffic";
import loadCarModel, {CarLevel, getWheels} from "~/app/world/street/carModels";
import {
	CarPictures, CarStride, createCarGeometries, createCarPictures, createUnderside, getCarMaterials
} from "~/app/three/carMaterials";
import {isPhone} from "~/app/three/engineChoice";

/** 估：離車身這麼近才用近景、中景，公尺。近景一台六萬面 */
export const NearMeters = 14;
export const MidMeters = 55;
export const PhoneNearMeters = 6;
export const PhoneMidMeters = 25;
/** 估：停車場一次幾十台，中景只用到這麼近（幾成）；近景照舊，中景的車裙近看是鋸齒 (#1324) */
const LotMidShare = 0.5;
/** A car on the edge between two levels does not go to and fro */
export const Stickiness = 1.15;
/** Cars this far outside the view are still there: their shadows reach into it */
const ViewMargin = 15;
/** The near version of a car takes 50 MB on the graphics card: it goes when nobody has stood beside one for this long */
export const KeepSeconds = 20;
const LoadsAtOnce = 2;
/** Milliseconds */
export const RetryAfter = 30000;

const Up = new THREE.Vector3(0, 1, 0);
const LargestCount = 256;

/** Metres from the eyes to what reaches so far around its middle, null where neither it nor its shadow is in the picture. More on a slow graphics card, which gets the simple versions nearer by */
export function getViewDistance({camera, world, quality}: ThreeContext, x: number, y: number, z: number, reach: number, scale: number): number | null {
	const inView = new THREE.Vector3(x + world.position.x, y, z + world.position.z).applyMatrix4(camera.matrixWorldInverse);
	const [across, along] = [1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]];
	const outside = reach + ViewMargin * scale;

	return inView.z > outside ||
		Math.abs(inView.x) > -inView.z * across + outside * Math.hypot(1, across) ||
		Math.abs(inView.y) > -inView.z * along + outside * Math.hypot(1, along) ?
		null : Math.max(0, inView.length() - reach) / scale / quality.level.houseReach;
}

/** The same thing in many places */
export class Copies {
	private readonly numbers = new Float32Array(LargestCount * CarStride);
	protected readonly buffer: any = new THREE.InstancedInterleavedBuffer(this.numbers, CarStride, 1);
	protected meshes: any[] = [];
	public count: number = 0;

	public constructor(protected readonly parent: any) {
		this.buffer.setUsage(THREE.DynamicDrawUsage);
	}

	protected setMeshes(meshes: any[]): void {
		this.meshes = meshes;

		for (const mesh of meshes) {
			mesh.frustumCulled = false;
			mesh.visible = false;
			allowAlike(mesh);
			this.parent.add(mesh);
		}
	}

	public add(place: any, size: number, turned: any, paint: any, isDriven: boolean | number, accent: any): void {
		if (this.count === LargestCount) {
			return;
		}

		this.numbers.set([
			place.x, place.y, place.z, size, turned.x, turned.y, turned.z, turned.w,
			paint.r, paint.g, paint.b, Number(isDriven), accent.r, accent.g, accent.b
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
}

class Undersides extends Copies {
	public constructor(parent: any) {
		super(parent);
		this.setMeshes([createUnderside(this.buffer)]);
		// before the windows that are seen in front of it
		this.meshes[0].renderOrder = -1;
	}
}

/** One body or wheel at one level, for all cars that show it */
class Piece extends Copies {
	public idle: number = 0;
	private pictures: CarPictures = null;

	public constructor(parent: any, public readonly name: string, public readonly level: CarLevel) {
		super(parent);
	}

	public get isLoaded(): boolean {
		return this.meshes.length > 0;
	}

	public async load(context: ThreeContext, paint: any, glass: any): Promise<void> {
		const model = await loadCarModel(this.name, this.level);
		const pictures = await createCarPictures(model, isPhone() ? 1024 : 2048);

		this.pictures = pictures;

		const geometries = createCarGeometries(model, this.buffer);
		const solid = new THREE.Mesh(geometries.solid, paint);

		Object.assign(solid.userData, pictures);

		solid.castShadow = solid.receiveShadow = true;
		const meshes = [solid, ...(geometries.glass ? [new THREE.Mesh(geometries.glass, glass)] : [])];

		// Its shaders and pictures are on the graphics card before it is seen: no hitch when a car drives up
		for (const mesh of meshes) {
			await context.warmup.prepare(mesh);
		}

		this.setMeshes(meshes);
	}

	public dispose(): void {
		for (const mesh of this.meshes) {
			mesh.removeFromParent();
			letGo(mesh);
		}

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
	private readonly paint: any;
	private readonly glass: any;
	private readonly undersides: Undersides;
	private readonly sizes: any[] = CarKinds.map(({width, length}) => new THREE.Color(width + 0.3, length + 0.3, 0));
	private readonly pieces: Map<string, Piece> = new Map();
	private readonly wanted: Set<Piece> = new Set();
	private loads: number = 0;
	private levels: WeakMap<Vehicle, CarLevel> = new WeakMap();
	private readonly paints: any[][][] = CarKinds.map(({paints}) => paints.map(paint =>
		[paint[0], paint[1] ?? 0].map(hex => new THREE.Color(hex))
	));
	private readonly limits: number[] = isPhone() ? [PhoneNearMeters, PhoneMidMeters] : [NearMeters, MidMeters];

	public constructor(private readonly context: ThreeContext) {
		({solid: this.paint, glass: this.glass} = getCarMaterials(context));
		this.undersides = new Undersides(this.group);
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

		this.undersides.count = 0;

		for (const view of cars) {
			this.addCar(view, street.isTraffic && !view.isParked);
		}

		this.undersides.show();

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

	private addCar({car, x, y, z, heading, pitch, roll, scale, dive, sway, isInLot}: CarView, isDriven: boolean): void {
		const {body, axles, length} = CarKinds[car.kind];
		const distance = getViewDistance(this.context, x, y, z, length / 2 * scale, scale);

		if (distance === null) {
			return;
		}

		const level = this.getLevel(car, distance, isInLot);
		const place = new THREE.Vector3(x - this.group.position.x, y, z - this.group.position.z);
		const turned = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, heading, roll, 'YXZ'));
		const [paint, accent] = this.paints[car.kind][car.paint];
		// the wheels stay on the road, the body moves on its springs (#529)
		const sprung = turned.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(dive, 0, sway, 'YXZ')));

		const shown = this.getPiece(body, level);
		const wheels = axles.map(({wheel}) => this.getPiece(wheel, level));

		// not before it has its wheels
		if (!shown || wheels.includes(undefined)) {
			return;
		}

		shown.add(place, scale, sprung, paint, isDriven, accent);
		// the model may have said its size since the start
		this.sizes[car.kind].r = CarKinds[car.kind].width + 0.3;
		this.sizes[car.kind].g = length + 0.3;
		this.undersides.add(place.clone().setY(y + 0.03), scale, turned, paint, isDriven, this.sizes[car.kind]);

		for (const [i, axle] of axles.entries()) {
			const {size = 1} = axle;
			const piece = wheels[i];

			for (const {at, isTurned} of getWheels(axle)) {
				const spot = new THREE.Vector3(...at).multiplyScalar(scale).applyQuaternion(turned).add(place);
				// It rolls over the road without slipping
				const spin = car.s / at[1] % (2 * Math.PI);
				const wheelTurn = turned.clone()
					.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), spin))
					.multiply(new THREE.Quaternion().setFromAxisAngle(Up, isTurned ? Math.PI : 0));

				piece.add(spot, scale * size, wheelTurn, paint, isDriven, accent);
			}
		}
	}

	private getLevel(car: Vehicle, distance: number, isInLot: boolean): CarLevel {
		const before = this.levels.get(car) ?? CarLevel.Far;
		const level = this.limits.findIndex((limit, i) => (
			distance < limit * (before <= i ? Stickiness : 1) * (isInLot && i === CarLevel.Mid ? LotMidShare : 1)
		));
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
			piece = new Piece(this.group, name, level);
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
			piece.load(this.context, this.paint, this.glass)
				.catch(e => {
					console.warn(`No ${piece.name} at level ${piece.level}`, e);
					setTimeout(() => this.wanted.add(piece), RetryAfter);
				})
				.finally(() => --this.loads);
		}
	}
}

export default (context: ThreeContext): ThreePart => new Cars(context);
