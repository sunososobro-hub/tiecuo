import System from "../System";
import SceneSystem from "./SceneSystem";
import TileSystem from "./TileSystem";
import Tile from "../objects/Tile";
import StretchedInstancedObject from "../objects/StretchedInstancedObject";
import {DoorHeight, DoorWidth, FrameWidth, OpenedBuilding} from "../world/interiors/openBuilding";
import getFittingRules, {FittingSettings} from "../world/fittings/fittingRules";
import loadFitting from "../world/fittings/fittingModels";
import {device} from "../device";
import {FittingKind, FittingKinds, FittingNumbers, WindowSizes} from "~/lib/tile-processing/tile3d/fittings";
import MathUtils from "~/lib/math/MathUtils";

/** Meters the camera moves before the nearest ones are looked for again */
const ChooseMeters = 2;
/** An interior opens or a shop moves in now and then: milliseconds until that is seen here */
const LookEvery = 250;
/** Buildings change from one tile to the next without a word: all is looked at again after this long */
const CollectEvery = 2000;
const Levels = ['near', 'far'] as const;
type Level = typeof Levels[number];

/** Is the window where this door was cut into the wall (openBuilding.ts paints the painted one over, #943) */
export function isInDoorway(
	window: {kind: FittingKind; x: number; y: number; z: number; wider: number}, {door, floorHeight}: Pick<OpenedBuilding, 'door' | 'floorHeight'>, scale: number
): boolean {
	const size = WindowSizes[window.kind.replace('Caged', '') as keyof typeof WindowSizes];

	if (!door || !size || window.y > floorHeight + (DoorHeight + FrameWidth) * scale) {
		return false;
	}

	const [dx, dz] = [window.x - door.x, window.z - door.z];
	const along = Math.abs(dx * door.inZ - dz * door.inX);
	const off = Math.abs(dx * door.inX + dz * door.inZ);

	return off < 0.4 * scale && along < (DoorWidth / 2 + FrameWidth + size[0] * window.wider / 2) * scale;
}

/** Hangs windows, cages, air conditioners and water tanks on the plain blocks near the camera (#1330). What goes where comes with the tile */
export default class FittingsSystem extends System {
	private readonly rules: FittingSettings | null = getFittingRules(location.search);
	/** Empty while loading, or when it could not be loaded: then the painted window is all there is */
	private readonly objects: Map<string, StretchedInstancedObject> = new Map();
	private chosen: {x: number; y: number; z: number; time: number; collected: number; key: string} =
		{x: Infinity, y: 0, z: 0, time: 0, collected: 0, key: ''};

	/** How far they are seen, of the usual distance: goes with the picture quality */
	public share: number = 1;

	public postInit(): void {
	}

	private getObject(kind: FittingKind, level: Level): StretchedInstancedObject | null {
		const name = `fitting_${kind}_${level}`;

		if (!this.objects.has(name)) {
			this.objects.set(name, null);
			loadFitting(kind, level).then(model => {
				const object = new StretchedInstancedObject(model);

				// Flat on the wall, or too far away for anybody to miss the shadow
				object.castsShadow = level === 'near' && !/^window(Wide|Half|Bath)$/.test(kind);
				this.objects.set(name, object);
				this.chosen.key = '';
				this.systemManager.getSystem(SceneSystem).addInstancedObject(name, object);
			}).catch(e => console.warn(`No ${name}: the painted windows stay`, e));
		}

		return this.objects.get(name);
	}

	/** Changes with everything that decides which ones there are, but for the camera */
	private getKey(tiles: Tile[]): string {
		return `${this.share}|${tiles.map(({localId, interiors, cutBuildings}) => `${localId}.${interiors.length}.${cutBuildings.size}`).join()}`;
	}

	private collect(tile: Tile, places: Map<string, number[]>, originX: number, originZ: number): void {
		const {fittings: {places: all, buildings}, position} = tile;
		const {x: cameraX, y: cameraY, z: cameraZ} = this.chosen;
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(position.x, position.z).lat);
		const size = (device === 'computer' ? 1 : this.rules.phone) * this.share * scale;
		const [near, far] = [this.rules.near * size, this.rules.far * size];

		for (let i = 0; i < all.length; i += FittingNumbers) {
			const [x, y, z] = [all[i + 1], all[i + 2], all[i + 3]];
			const [dx, dz] = [position.x + x - cameraX, position.z + z - cameraZ];
			const distance = Math.hypot(dx, y - cameraY, dz);

			if (distance > far) {
				continue;
			}

			const kind = FittingKinds[all[i]];
			const at = i / FittingNumbers * 2;
			const building = Tile.getPackedId(buildings[at], buildings[at + 1]);
			const wider = all[i + 5];

			// Another tile draws it, it was taken away, or its ground floor is a shop now with a front of its own
			if (!tile.isDrawnHere(building) || tile.cutBuildings.has(building) && !kind.startsWith('tank')) {
				continue;
			}

			if (tile.interiors.some(interior => isInDoorway({kind, x, y, z, wider}, interior, scale))) {
				continue;
			}

			const name = `${kind}_${distance < near ? 'near' : 'far'}`;

			if (!places.has(name)) {
				places.set(name, []);
			}

			places.get(name).push(position.x + x - originX, y, position.z + z - originZ, scale, all[i + 4], wider, all[i + 6], 1);
		}
	}

	public update(): void {
		if (!this.rules) {
			return;
		}

		const {x, y, z} = this.systemManager.getSystem(SceneSystem).objects.camera.position;
		const now = performance.now();
		const hasMoved = Math.hypot(x - this.chosen.x, y - this.chosen.y, z - this.chosen.z) > ChooseMeters;

		if (!hasMoved && now - this.chosen.time < LookEvery) {
			return;
		}

		const tiles = [...this.systemManager.getSystem(TileSystem).tiles.values()].filter(({fittings}) => fittings?.places.length > 0);
		const key = this.getKey(tiles);

		this.chosen.time = now;

		if (!hasMoved && key === this.chosen.key && now - this.chosen.collected < CollectEvery) {
			return;
		}

		Object.assign(this.chosen, {x, y, z, key, collected: now});

		const [originX, originZ] = [Math.round(x), Math.round(z)];
		const places: Map<string, number[]> = new Map();

		tiles.forEach(tile => this.collect(tile, places, originX, originZ));

		for (const kind of FittingKinds) {
			for (const level of Levels) {
				const list = places.get(`${kind}_${level}`) ?? [];
				const object = list.length || this.objects.has(`fitting_${kind}_${level}`) ? this.getObject(kind, level) : null;

				if (object && (list.length || object.instanceCount)) {
					object.position.set(originX, 0, originZ);
					object.updateMatrix();
					object.updateMatrixWorld();
					object.placeInstances(list);
				}
			}
		}
	}
}
