import System from "../System";
import SceneSystem from "./SceneSystem";
import TileSystem from "./TileSystem";
import Tile from "../objects/Tile";
import StretchedInstancedObject from "../objects/StretchedInstancedObject";
import isInDoorway from "../world/fittings/isInDoorway";
import isOnCutWall from "../world/fittings/isOnCutWall";
import isBehindHouse, {HouseBox, isNearHouse, readHouseBoxes} from "../world/fittings/isBehindHouse";
import type {Vertex} from "../world/interiors/openBuilding";
import getFittingRules, {FittingSettings} from "../world/fittings/fittingRules";
import loadFitting, {getShadowBounds, hasShadow, isFine} from "../world/fittings/fittingModels";
import {createShadowBox, getShadowPlace} from "../objects/models/shadowBox";
import {device} from "../device";
import {FittingKind, FittingKinds, FittingNumbers, isOnRoof} from "~/lib/tile-processing/tile3d/fittings";
import MathUtils from "~/lib/math/MathUtils";

/** Meters the camera moves before the nearest ones are looked for again */
const ChooseMeters = 2;
/** An interior opens or a shop moves in now and then: milliseconds until that is seen here */
const LookEvery = 250;
/** Buildings change from one tile to the next without a word: all is looked at again after this long */
const CollectEvery = 2000;
const ShadowName = 'fitting_shadow';
/** Of each in the instances: x, y, z, scale, turn, wider, higher, deeper */
const PlaceNumbers = 8;

/** Hangs windows, cages, air conditioners and rolling shutters on the plain blocks near the camera, and puts tanks and rooms on their roofs (#1330). What goes where comes with the tile */
export default class FittingsSystem extends System {
	private readonly rules: FittingSettings | null = getFittingRules(location.search);
	/** Empty while loading, or when it could not be loaded: then the painted window is all there is */
	private readonly objects: Map<FittingKind, StretchedInstancedObject> = new Map();
	private shadows: StretchedInstancedObject = null;
	private readonly houses: WeakMap<Tile, HouseBox[]> = new WeakMap();
	/** By what is left of a building: does the wall behind a thing still stand */
	private readonly onCutWalls: WeakMap<Vertex[], Map<number, boolean>> = new WeakMap();
	private chosen: {x: number; y: number; z: number; time: number; collected: number; key: string} =
		{x: Infinity, y: 0, z: 0, time: 0, collected: 0, key: ''};

	/** How far they are seen, of the usual distance: goes with the picture quality */
	public share: number = 1;

	public postInit(): void {
	}

	private getObject(kind: FittingKind): StretchedInstancedObject | null {
		if (!this.objects.has(kind)) {
			this.objects.set(kind, null);
			loadFitting(kind).then(model => {
				const object = new StretchedInstancedObject(model);

				object.castsShadow = false;
				this.objects.set(kind, object);
				this.chosen.key = '';
				this.systemManager.getSystem(SceneSystem).addInstancedObject(`fitting_${kind}`, object);
			}).catch(e => console.warn(`No ${kind}: the painted windows stay`, e));
		}

		return this.objects.get(kind);
	}

	private getShadows(): StretchedInstancedObject {
		if (!this.shadows) {
			this.shadows = new StretchedInstancedObject(createShadowBox());
			this.shadows.isShadowOnly = true;
			this.systemManager.getSystem(SceneSystem).addInstancedObject(ShadowName, this.shadows);
		}

		return this.shadows;
	}

	/** Changes with everything that decides which ones there are, but for the camera */
	private getKey(tiles: Tile[]): string {
		return `${this.share}|${tiles.map(({localId, interiors, cutBuildings}) => `${localId}.${interiors.length}.${cutBuildings.size}`).join()}`;
	}

	/** Worked out once for each thing, as long as the building is not cut anew */
	private isLeft(left: Vertex[], index: number, ask: () => boolean): boolean {
		const known = this.onCutWalls.get(left) ?? new Map<number, boolean>();

		if (!known.has(index)) {
			known.set(index, ask());
			this.onCutWalls.set(left, known);
		}

		return known.get(index);
	}

	/** The townhouses of all tiles so near that something may hang behind their walls */
	private getHouses(): HouseBox[] {
		const {x, z} = this.chosen;

		return [...this.systemManager.getSystem(TileSystem).tiles.values()].flatMap(tile => {
			// Those of the map do not move: read once, also when a shop takes one away and it is drawn in another way
			if (!this.houses.has(tile) && tile.instanceBuffers.size) {
				this.houses.set(tile, readHouseBoxes(tile));
			}

			return (this.houses.get(tile) ?? []).filter(house => isNearHouse(house, x, z, this.rules.far * 1.3));
		});
	}

	private collect(tile: Tile, houses: HouseBox[], places: Map<FittingKind, number[]>, originX: number, originZ: number): void {
		const {fittings: {places: all, buildings}, position} = tile;
		const {x: cameraX, y: cameraY, z: cameraZ} = this.chosen;
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(position.x, position.z).lat);
		const size = (device === 'computer' ? 1 : this.rules.phone) * this.share * scale;
		const [far, fine] = [this.rules.far * size, this.rules.fine * size];

		for (let i = 0; i < all.length; i += FittingNumbers) {
			const [x, y, z] = [all[i + 1], all[i + 2], all[i + 3]];
			const [dx, dz] = [position.x + x - cameraX, position.z + z - cameraZ];
			const distance = Math.hypot(dx, y - cameraY, dz);

			if (distance > far) {
				continue;
			}

			const kind = FittingKinds[all[i]];

			// Of a window with a cage the window stays
			if (distance > fine && isFine(kind) && !kind.endsWith('Caged')) {
				continue;
			}

			const at = i / FittingNumbers * 2;
			const building = Tile.getPackedId(buildings[at], buildings[at + 1]);
			const wider = all[i + 5];

			// Another tile draws it, or it was taken away
			if (!tile.isDrawnHere(building)) {
				continue;
			}

			const left = isOnRoof(kind) ? null : tile.cutBuildings.get(building);

			// Its ground floor is a shop now with a front of its own: only what still has a wall behind it
			if (left && !this.isLeft(left, i, () => isOnCutWall({kind, x, y, z, rotation: all[i + 4], wider, higher: all[i + 6]}, left, scale))) {
				continue;
			}

			// A house on the edge of two tiles may be a townhouse in the one and a plain block in the other
			if (isBehindHouse({kind, x: position.x + x, y, z: position.z + z, rotation: all[i + 4], wider}, houses, scale)) {
				continue;
			}

			if (tile.interiors.some(interior => isInDoorway({kind, x, y, z, wider}, interior, scale))) {
				continue;
			}

			const shown = distance > fine ? kind.replace('Caged', '') as FittingKind : kind;

			if (!places.has(shown)) {
				places.set(shown, []);
			}

			places.get(shown).push(position.x + x - originX, y, position.z + z - originZ, scale, all[i + 4], wider, all[i + 6], 1);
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
		const places: Map<FittingKind, number[]> = new Map();
		const shadows: number[] = [];

		const houses = this.getHouses();

		tiles.forEach(tile => this.collect(tile, houses, places, originX, originZ));

		for (const kind of FittingKinds) {
			const list = places.get(kind) ?? [];
			const object = list.length || this.objects.has(kind) ? this.getObject(kind) : null;

			if (!object) {
				continue;
			}

			this.place(object, list, originX, originZ);

			for (let i = 0; i < list.length && hasShadow(kind); i += PlaceNumbers) {
				shadows.push(...getShadowPlace(getShadowBounds(kind, object.model.boundingBox), list.slice(i, i + PlaceNumbers)));
			}
		}

		if (shadows.length || this.shadows) {
			this.place(this.getShadows(), shadows, originX, originZ);
		}
	}

	private place(object: StretchedInstancedObject, list: number[], x: number, z: number): void {
		if (list.length || object.instanceCount) {
			object.position.set(x, 0, z);
			object.updateMatrix();
			object.updateMatrixWorld();
			object.placeInstances(list);
		}
	}
}
