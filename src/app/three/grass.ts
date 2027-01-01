import '../../../partmoor/grass.js';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import Config from "~/app/Config";
import Tile from "~/app/objects/Tile";
import ControlsSystem from "~/app/systems/ControlsSystem";
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB from "~/app/objects/models/parseGLB";
import MathUtils from "~/lib/math/MathUtils";
import {readForestRoom, RoomLowest} from "~/lib/tile-processing/tile3d/forestRoom";
import {getGroundKind, GroundKind} from "~/app/three/projectedRuns";
import DitchClear from "~/app/three/ditchClear";
import {Bare, getGrowth, getStraw, GroundIndex, GroundPiece, Growth, smooth} from "~/app/three/grassLand";
import {isPhone} from "~/app/three/engineChoice";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {isSnowy} from "~/app/three/snow";

const Model = 'styles/taiwan/lowpoly/nature/grass_tuft.glb';
/** Of the model, meters */
const Tall = 0.3;
/** How far a tuft of size 1 reaches to the side, and how far the wind bends its tips on top of that. Meters */
const [TuftReach, Sway] = [0.16, 0.1];
/** The largest of the sizes of partmoor */
const LargestTuft = 1.25;
const {TileSize} = Config;
/** From higher up than this the blades are thinner than a pixel. Meters over the ground */
const HighestEye = 30;
/** What stands within this many meters, a wall or a pole, has weeds at its foot, and so has the edge of the road */
const [WallReach, RoadReach] = [0.24, 0.3];
/** Rise per meter from which it gets less, and where it ends: banks have plants of their own (#297) */
const [SlopeFrom, SlopeTo] = [0.3, 0.6];
/** Reach of the feet, meters */
const StepReach = 0.55;
const RetryAfter = 20000;

interface Grass {
	object: any;
	count: number;
	update(deltaTime: number, camera: any): void;
	setAmount(share: number): void;
	setWalker(x: number, y: number, z: number, reach?: number): void;
	setOrigin(x: number, z: number): void;
}

const Parts = Partmoor as unknown as {createGrass(three: any, options: Record<string, any>): Grass};

async function loadTuft(): Promise<any> {
	const {position, normal, color, indices} = parseGLB(await ModelLibrary.loadRemote(Model));
	const geometry = new THREE.BufferGeometry();

	geometry.setIndex(new THREE.BufferAttribute(indices, 1));
	geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
	geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
	geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));

	return geometry;
}

/** Blades of grass around the camera (#223), in one draw call: meadows, lawns and the weeds in the joints of the concrete. Where: grassLand.ts */
export default function createGrass(context: ThreeContext): ThreePart {
	const {heights, builtUp, systemManager} = context;
	const tiles: Map<string, Tile> = new Map();
	const pieces: Map<Tile, GroundPiece[]> = new Map();
	/** Null while it is being worked out */
	const grounds: Map<Tile, GroundIndex | null> = new Map();
	const ditches: Map<Tile, DitchClear | null> = new Map();
	/** Map units in a meter there. By the place, not by the pivot, which may not be in place yet when the grass starts */
	const toScale = (x: number, z: number): number => MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
	const toKey = (x: number, z: number): string => `${Math.floor(x / TileSize)},${Math.floor(z / TileSize)}`;
	const getTile = (x: number, z: number): Tile => tiles.get(toKey(x, z));
	const controls = systemManager.getSystem(ControlsSystem);
	let grass: Grass = null;

	/** Only the tiles right around the camera are asked for */
	const getGround = (tile: Tile): GroundIndex | null => {
		if (!grounds.has(tile)) {
			grounds.set(tile, null);
			context.work.add(function* () {
				// It may have gone by now
				const index = pieces.has(tile) ? yield* GroundIndex.build(pieces.get(tile)) : null;

				if (pieces.has(tile)) {
					ditches.set(tile, DitchClear.from(tile.trenches, pieces.get(tile), toScale(tile.position.x, tile.position.z)));
					grounds.set(tile, index);
				}
			}, {order: 0, key: `grass${tile.localId}`});
		}

		return grounds.get(tile);
	};

	/** Mercator meters to those of the pattern on the ground, which starts again at every pivot */
	const toPattern = (x: number, z: number): [number, number] => {
		const {pivot, view: {patternOffset: {value: offset}}} = context;

		return [x - pivot.x + offset.x, z - pivot.y + offset.y];
	};

	const readTexture = (x: number, z: number): number => {
		const tile = getTile(x, z);

		return grounds.get(tile)?.getTexture(x - tile.position.x, z - tile.position.z, ...toPattern(x, z)) ?? -1;
	};

	const isRoad = (x: number, z: number): boolean => getGroundKind(readTexture(x, z)) === GroundKind.Road;

	const isAtEdge = (x: number, z: number): boolean => {
		const pushed = controls.collision.push(x, z, heights.getHeightAt(x, z) + 0.2, WallReach);

		return Math.hypot(pushed.x - x, pushed.z - z) > 0.001 ||
			isRoad(x + RoadReach, z) || isRoad(x - RoadReach, z) || isRoad(x, z + RoadReach) || isRoad(x, z - RoadReach);
	};

	/** A house stands there, or a shop with its pavement */
	const isCovered = (x: number, z: number): boolean => {
		const {collision} = controls;

		return collision.getFloorHeight(x, z, heights.getHeightAt(x, z)) !== null || collision.getRoofHeight(x, z) !== null;
	};

	/** Whether a blade would hang into a ditch, which may be that of the next tile (mapmoor#82) */
	const isByDitch = (x: number, z: number, reach: number): boolean => [-reach, reach].some(dx => [-reach, reach].some(dz => {
		const tile = getTile(x + dx, z + dz);

		return !!ditches.get(tile)?.isNear(x - tile.position.x, z - tile.position.z, reach);
	}));

	/** How tall is asked right after how much, for the same place */
	let lastScale = 0;

	/** @param lot what the density has to be above for this one to grow: the costly questions are asked last, and only then */
	const findGrowth = (x: number, z: number, lot: number): Growth => {
		const tile = getTile(x, z);

		// nothing on the track of the scenery train (#1163)
		if (!tile || heights.isCleared(x, z)) {
			return Bare;
		}

		const [north, east] = [(x - tile.position.x) / TileSize, (z - tile.position.z) / TileSize];
		const room = tile.forestRoom ? readForestRoom(tile.forestRoom, north, east) : RoomLowest;
		// Dead leaves lie in the wood, and beside a road through it the shrubs come up to the asphalt: as the ground is drawn
		const open = 1 - smooth(-0.2, 2.5, room);
		const usage = builtUp.getUsage(tile, north, east) * (1 - 0.6 * smooth(0, 2, room));
		const {density, scale} = open > lot ?
			getGrowth(...toPattern(x, z), readTexture(x, z), usage, () => isAtEdge(x, z), lot,
				(dx, dz) => builtUp.getUsage(tile, north + dx / TileSize, east + dz / TileSize)) : Bare;

		if (density * open <= lot || isSnowy(x, z, heights.getHeightAt(x, z))) {
			return Bare;
		}

		const share = density * open * (1 - smooth(SlopeFrom, SlopeTo, heights.getSlopeAt(x, z)));

		// There is no house where nothing is built up
		return share <= lot || isByDitch(x, z, (TuftReach * LargestTuft * scale + Sway) * toScale(x, z)) || usage > 0 && isCovered(x, z) ? Bare : {density: share, scale};
	};

	const start = async (): Promise<void> => {
		const geometry = await loadTuft();
		const phone = isPhone();
		const {pivot} = context;

		const made = Parts.createGrass(THREE, {
			TSL,
			geometry,
			tall: Tall,
			vertexColors: true,
			cull: true,
			origin: [pivot.x, pivot.y],
			radius: phone ? 18 : 28,
			perM2: phone ? 10 : 18,
			max: phone ? 5000 : 18000,
			chunk: 4,
			buildMs: phone ? 1 : 1.5,
			sway: 0.07,
			root: '#47542a',
			tip: '#80994d',
			dry: '#bba769',
			dryShare: 0.03,
			height: (x: number, z: number) => heights.getHeightAt(x, z),
			density: (x: number, z: number, lot: number): number => {
				const growth = findGrowth(x, z, lot);

				lastScale = growth.scale * toScale(x, z);

				return growth.density;
			},
			scale: () => lastScale,
			// The lawns of the map are green, open land is yellowish everywhere
			dryness: (x: number, z: number) => (readTexture(x, z) >= 0 ? 0.1 : 0.4 + 0.5 * getStraw(...toPattern(x, z))),
			ready: (x0: number, z0: number, x1: number, z1: number) => {
				if (!controls.collision || !heights.isKnown((x0 + x1) / 2, (z0 + z1) / 2)) {
					return false;
				}

				const corners = [getTile(x0, z0), getTile(x1, z0), getTile(x0, z1), getTile(x1, z1)];

				// Asked for all of them at once
				if (corners.filter(tile => tile && !getGround(tile)).length > 0 || !corners.some(tile => tile)) {
					return false;
				}

				// A square on the seam is sown again when the other tile arrives, and all of them when a shop is put up
				return corners.reduce((sum, tile) => (sum * 31 + (tile ? tile.localId * 64 + tile.shopFloors.length + 1 : 0)) % 2 ** 40, 0) + heights.cutVersion;
			}
		});

		// The shader is made on the side
		made.object.geometry.instanceCount = 1;
		await context.warmup.prepare(made.object);
		grass = made;
		context.quality.onChange(({grass: share}) => grass.setAmount(share));
		context.scene.add(grass.object);
	};

	const tryToStart = (): void => {
		start().catch(error => {
			console.error('No grass, trying again', error);
			setTimeout(tryToStart, RetryAfter);
		});
	};

	tryToStart();

	return {
		update(deltaTime: number): void {
			if (!grass) {
				return;
			}

			const {pivot, camera} = context;
			const {x, y, z} = camera.position;
			const isNear = context.mapShare < 1 && y - heights.getHeightAt(x + pivot.x, z + pivot.y) < HighestEye;

			grass.object.visible = isNear;

			if (!isNear) {
				return;
			}

			const {walkState, personPosition: person} = controls;

			if (walkState === 'walking') {
				grass.setWalker(person.x - pivot.x, heights.getHeightAt(person.x, person.z), person.z - pivot.y, StepReach);
			} else {
				grass.setWalker(0, -1e6, 0);
			}

			grass.setOrigin(pivot.x, pivot.y);
			grass.update(deltaTime, camera);
			grass.object.visible = grass.count > 0;
		},
		addTile(tile: Tile, _group: any, ground: GroundPiece[]): void {
			pieces.set(tile, ground);
			tiles.set(toKey(tile.position.x + TileSize / 2, tile.position.z + TileSize / 2), tile);
		},
		removeTile(tile: Tile): void {
			tiles.delete(toKey(tile.position.x + TileSize / 2, tile.position.z + TileSize / 2));
			grounds.delete(tile);
			ditches.delete(tile);
			pieces.delete(tile);
		}
	};
}
