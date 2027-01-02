import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import Config from "~/app/Config";
import Tile from "~/app/objects/Tile";
import ControlsSystem from "~/app/systems/ControlsSystem";
import plants from "~/app/objects/models/plantList";
import BankFaces from "~/app/three/bankFaces";
import BankGrowth from "~/app/three/bankGrowth";
import {isPhone} from "~/app/three/engineChoice";
import ForestParts, {AroundForest, BankLayers} from "~/app/three/forestParts";
import LandCover, {drawLand} from "~/app/three/landCover";
import {getReaches, keepClear} from "~/app/three/OccupiedGround";
import type {GroundPiece} from "~/app/three/grassLand";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import loadPlantAssets from "~/app/three/plantAssets";
import PlantTurn from "~/app/three/plantTurn";
import {getIslandSteep} from "~/app/three/islandGround";
import {getLeafClear, setLeafSight} from "~/app/three/sightClear";
import createSteepSquares from "~/app/three/steepSquares";
import {isStoryMode} from "~/app/storyMode";
import createYardLayers, {getSizes, YardRules} from "~/app/three/yards";
import config from "~/resources/config.json";
import getMapmoor from "~/lib/mapmoor";

/** The land of tiles nearer than this is known in detail, that of tiles much farther is forgotten. Meters */
const LandReach = 260;
/** A shadow map this wide shows no blade of grass. Meters */
const WidestShadow = 260;
/** Rock lies on the ground: only what is close by throws a shadow one can see */
const WidestRockShadow = 60;
/** Trees are higher: the nearest shadow map shows them from a low flight too, but not with the camera so far above the ground. Meters */
const WidestYardShadow = 450;
const HighestForYardShadow = 30;
/** How far the wind bends the tips of long grass and shrubs. Meters */
const Sway = 0.06;
const RetryAfter = 20000;
/** What is known of the foot of the rocks is worked out again after so long. Milliseconds */
const KeepFor = 1500;
/** Whether a square is steep is measured again after so long, and when a tile comes or goes. Milliseconds */
const KeepSteepFor = 10000;
/** Measuring in one frame of the survival story (#1148); the other games measure all at once. Milliseconds */
const SteepBudget = 2;

type AroundReady = (x0: number, z0: number, x1: number, z1: number) => number | string | false;

/**
 * The slopes beside roads (#297): long grass over the kerb, shrubs and stones that lie half in the earth; bare rock where it is
 * too steep for them. Four draw calls, and one more where yards are near, for the trees and bushes there (yards.ts, #1301)
 */
export default function createBank(context: ThreeContext): ThreePart {
	const {scene, pivot, sun, quality, warmup, work, heights, occupied, snow} = context;
	const {TileSize} = Config;
	const height = (x: number, z: number): number => heights.getHeightAt(x, z);
	const tiles: Map<Tile, {ground: GroundPiece[]; isDrawn: boolean}> = new Map();
	const middle = ({position}: Tile): [number, number] => [position.x + TileSize / 2, position.z + TileSize / 2];
	const land = new LandCover((x, z) => heights.isKnown(x, z) ? height(x, z) : null, (steps, x, z) => {
		work.add(steps, {order: Math.hypot(x - pivot.x - context.camera.position.x, z - pivot.y - context.camera.position.z)});
	});
	// nothing grows on the track of the scenery train (#1163), not on the banks beside it either
	const isBare = (x: number, z: number): boolean => heights.isCleared(x, z);
	const isWood = (x: number, z: number): boolean => {
		for (const [{position, forestRoom}] of tiles) {
			if (x >= position.x && z >= position.z && x < position.x + TileSize && z < position.z + TileSize) {
				return !!forestRoom && getMapmoor().readForestRoom(forestRoom, (x - position.x) / TileSize, (z - position.z) / TileSize) > 0;
			}
		}

		return false;
	};
	const growth = new BankGrowth(land, height, isWood);
	const faces = new BankFaces(land, height, (x, z) => occupied.mayStand('bankStone', x, z, 0), getIslandSteep);
	const groves: {grove: AroundForest; turn: PlantTurn; isSolid: boolean; highest: number}[] = [];
	/** Asked of every square around the camera with every pass, and each answer reads the height dozens of times (#598) */
	const steep = createSteepSquares(KeepSteepFor, isStoryMode ? SteepBudget : 0);
	const isSteep = (x0: number, z0: number, x1: number, z1: number): boolean | null => (
		steep.get(`${x0},${z0}`, () => faces.hasSteepLand(x0, z0, x1, z1))
	);
	const rules = ForestParts.bankRules({
		seed: 297,
		// the sun of `outdoor` is strong
		light: 0.74,
		tuft: 0.48,
		height,
		cover: (x, z) => {
			const cover = isBare(x, z) || snow.isSnowy(x, z) ? 0 : growth.getCover(x, z);

			return cover > 0 ? cover * (1 - 0.8 * faces.getRock(x, z)) : 0;
		},
		edge: (x, z) => land.getRoadDistance(x, z),
		dry: (_x, _z, y) => growth.getDryness(y),
		stony: (x, z) => isBare(x, z) ? 0 : faces.getStones(x, z)
	});

	const add = async (kinds: string[], own: BankLayers | ((assets: any) => BankLayers), options: Record<string, unknown>, widestShadow: number = WidestShadow, highest: number = Infinity): Promise<void> => {
		const assets = await loadPlantAssets(name => {
			// The nearest silvergrass is its middle model: the full one has 4000 triangles
			const isFull = name === 'silvergrass';

			// Those of yards end before they would turn into flat pictures: a second draw and a second picture less. What is never seen is one that is there anyway
			if (name.startsWith('garden/')) {
				return name.endsWith('_far') ? 'forest/shrub_wild_far' : name;
			}

			return isFull ? 'silvergrass_mid' : (/^(bank|silvergrass)_/.exec(name) ? (name.startsWith('bank') ? 'bank/' : '') : 'forest/') + name;
		}, kinds);
		const turn = new PlantTurn();
		const ready = (options.ready as AroundReady) ??
			((x0: number, z0: number, x1: number, z1: number): string | false => land.getState((x0 + x1) / 2, (z0 + z1) / 2, performance.now()));
		const grove = ForestParts.createForestAround(THREE, TSL, {
			assets,
			rules: keepClear(typeof own === 'function' ? own(assets) : own, options.solid ? 'bankStone' : 'bankPlant', getReaches(assets.plants), options.solid ? 0 : Sway, occupied),
			height,
			sun,
			lean: true,
			sink: 0,
			farShadow: false,
			// The alpha of the picture is the share of the sky's light (#281)
			coverage: false,
			buildMs: 1.5,
			origin: [pivot.x, pivot.y],
			...options,
			...turn.options,
			// a square is planted again when the ground gave way somewhere (`cutVersion`)
			ready: (x0, z0, x1, z1) => {
				const state = !turn.isOver && snow.isKnown((x0 + x1) / 2, (z0 + z1) / 2) && ready(x0, z0, x1, z1);

				return state !== false && `${state}:${heights.cutVersion}`;
			}
		});

		grove.uniforms.glow.value = 0.45;
		limitShadows(grove, widestShadow);

		// The shaders are made on the side
		for (const mesh of [grove.near, grove.far]) {
			mesh.visible = true;
			mesh.geometry.instanceCount = 1;
		}

		await warmup.prepare(grove.object);
		scene.add(grove.object);
		groves.push({grove, turn, isSolid: Boolean(options.solid), highest});
		quality.onChange(({forest}) => grove.setAmount(forest));
	};
	const near = isPhone() ? 0.65 : 1;
	const reach = (...levels: number[]): number[] => levels.map(level => level * near);
	const tryToAdd = (...what: Parameters<typeof add>): void => {
		add(...what).catch(error => {
			console.warn('Nothing grows on the banks, trying again', error);
			setTimeout(() => tryToAdd(...what), RetryAfter);
		});
	};

	tryToAdd(plants.bank.plants, rules.plants, {
		levels: reach(18, 48, 130), underLevels: reach(8, 17, 33), most: [18000, 16000], sway: 1.3
	});
	tryToAdd(plants.bank.stones, rules.stones, {
		solid: true, sway: 0, levels: reach(14, 40, 120), underLevels: reach(6, 14, 34), most: [8000]
	});

	tryToAdd(plants.yards, ({plants: models}) => createYardLayers({
		land, growth, faces, height, isWood, isBare: (x, z) => isBare(x, z) || snow.isSnowy(x, z), sizes: getSizes(models),
		rules: config.yards as unknown as YardRules
	}), {
		// the last before the middle one: nothing is ever drawn in the far material
		sway: 0.8, levels: reach(22, 180, 140), underLevels: reach(14, 100, 75), most: [16000, 1]
	}, WidestYardShadow, HighestForYardShadow);

	const getLandState = (x0: number, z0: number, x1: number, z1: number): string | false =>
		land.getState((x0 + x1) / 2, (z0 + z1) / 2, performance.now());

	tryToAdd(plants.bank.faces, {big: (...square) => faces.grow(...square), under: () => []}, {
		solid: true, sway: 0, levels: reach(36, 100, 300), underLevels: [1, 2, 3], most: [16000],
		// Level land need not be measured to know that there is no rock on it
		ready: (x0: number, z0: number, x1: number, z1: number) => {
			if (!heights.isKnown((x0 + x1) / 2, (z0 + z1) / 2)) {
				return false;
			}

			const is = isSteep(x0, z0, x1, z1);

			return is === null ? false : is ? getLandState(x0, z0, x1, z1) : 'level';
		}
	}, WidestRockShadow);
	let forgotten = 0;

	/** The land of the tiles around the camera, one after the other in spare time */
	const updateLand = (): void => {
		const {x, z} = context.camera.position;

		for (const [tile, entry] of tiles) {
			const [north, east] = middle(tile);
			const distance = Math.max(Math.abs(north - pivot.x - x), Math.abs(east - pivot.y - z)) - TileSize / 2;

			if (!entry.isDrawn && distance < LandReach) {
				entry.isDrawn = true;
				work.add(function *() {
					occupied.prepare(tile);
					yield;

					const cells = yield *drawLand(tile.builtUpLand, entry.ground);

					if (tiles.get(tile) === entry) {
						land.setTile(north, east, tile.localId, cells);
					}
				}, {order: distance, key: `land${tile.localId}`});
			} else if (entry.isDrawn && distance > LandReach + TileSize) {
				entry.isDrawn = false;
				work.drop(`land${tile.localId}`);
				land.removeTile(north, east);
			}
		}
	};

	return {
		addTile: (tile, _group, ground): void => {
			tiles.set(tile, {ground, isDrawn: false});
			steep.age();
		},
		removeTile: (tile): void => {
			tiles.delete(tile);
			work.drop(`land${tile.localId}`);
			land.removeTile(...middle(tile));
			steep.age();
		},
		update: (deltaTime): void => {
			steep.step();
			updateLand();

			if (performance.now() - forgotten > KeepFor) {
				forgotten = performance.now();
				faces.forget();
			}

			growth.setPattern(pivot, context.view.patternOffset.value);

			const {body} = context.systemManager.getSystem(ControlsSystem);
			const leafClear = getLeafClear(body?.cameraDistance);

			setLeafSight(body, pivot);

			const {x, y, z} = context.camera.position;
			const above = y - height(x + pivot.x, z + pivot.y);

			for (const {grove, turn, isSolid, highest} of groves) {
				// not only left out of the map: what throws none needs no shader for it either
				grove.near.castShadow = !(above > highest);
				// shrubs and long grass between the camera and the person are left out as in the woods (#991), stones are not
				grove.uniforms.clear.value = isSolid ? 0 : leafClear;
				grove.object.visible = context.mapShare < 1;
				grove.setOrigin(pivot.x, pivot.y);
				turn.begin();
				grove.update(deltaTime, context.camera);
			}
		}
	};
}

/** What stands first in the buffers is nearest: each shadow map draws only as many as it can show */
function limitShadows({near, within}: AroundForest, widest: number): void {
	const {geometry} = near;
	let all = 0;

	near.onBeforeShadow = (_renderer: any, _object: any, _camera: any, shadowCamera: any): void => {
		const width = shadowCamera.right - shadowCamera.left;

		all = geometry.instanceCount;
		geometry.instanceCount = width > widest ? 0 : Math.min(all, within(width).near);
	};
	near.onAfterShadow = (): void => {
		geometry.instanceCount = all;
	};
}
