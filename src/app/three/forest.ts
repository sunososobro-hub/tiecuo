import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import ForestParts, {AroundForest, ForestGroup} from "~/app/three/forestParts";
import config from "~/resources/config.json";
import Config from "~/app/Config";
import Tile from "~/app/objects/Tile";
import ControlsSystem from "~/app/systems/ControlsSystem";
import {isPhone} from "~/app/three/engineChoice";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {CrownsFrom, getForestShares, guessTrees} from "~/app/three/forestLand";
import loadPlants, {loadLateTrees} from "~/app/three/forestPlants";
import {createForestMix, LateTrees} from "~/app/three/forestKinds";
import {getReaches} from "~/app/three/OccupiedGround";
import PlantTurn from "~/app/three/plantTurn";
import throwShadows from "~/app/three/throwShadows";
import getMapmoor from "~/lib/mapmoor";
import {RoomLowest} from "~/lib/tile-processing/tile3d/forestRoom";
import {getRockShare} from "~/app/three/rock";
import {getLeafClear} from "~/app/three/sightClear";

const Seed = 250;
/** Farther than any shadow map of the wood reaches over its edge. Meters */
const ShadowLength = 60;
/** Half the width of a trunk that is walked into, at scale 1, where `woods.trunks` of config.json says nothing. Meters */
const TrunkHalf = 0.28;
/** The largest a tree of the woods gets, in partmoor's `forestRules` */
const LargestTree = 1.6;
const RetryAfter = 20000;
/** What grows under the trees in partmoor's `forestRules`, and the largest size it gets there */
const Undergrowth = ['silvergrass', 'weed_flower', 'shrub_wild', 'fern_clump', 'giant_taro'];
const LargestUndergrowth = 1.35;
/** The flat trees on the hills beyond (#1207): how far they go, meters, and how many there may be */
const Distant = {to: 1600, most: 16000};
const PhoneDistant = {to: 1000, most: 6000};
/** The second look at a leaf may be off by so many steps of the depth: a tenth of a millimeter at 10 m */
const DepthLift = 256;
/** Share of rock in the ground from which on no tree stands there */
const MostRock = 0.4;
/** To both sides of a place, for how steep a hill is. Meters */
const HillStep = 20;

/** No trunk stands closer to the mountain trail of the island: one walks there for the view. Meters */
const PathRoom = 3.5;

/** The woods of the map (#250): dense, down to the ferns, in two draw calls. Where they stand comes with the tiles (`forestRoom.ts`) */
export default function createForest(context: ThreeContext): ThreePart {
	const {heights, occupied, snow, systemManager} = context;
	const tiles: Map<string, Tile> = new Map();
	const {TileSize} = Config;
	const toKey = (x: number, z: number): string => `${Math.floor(x / TileSize)},${Math.floor(z / TileSize)}`;
	const getTile = (x: number, z: number): Tile => tiles.get(toKey(x, z));
	const getRoom = (x: number, z: number): number => {
		const tile = getTile(x, z);

		return tile?.forestRoom && !heights.isCleared(x, z, PathRoom) ?
			getMapmoor().readForestRoom(tile.forestRoom, (x - tile.position.x) / TileSize, (z - tile.position.z) / TileSize) : RoomLowest;
	};
	/** Nothing grows in the snow, nor on the rock above the woods */
	const isBare = (x: number, z: number, height: number, slope: number): boolean =>
		snow.isSnowy(x, z, true) || getRockShare(x, z, height, slope) > MostRock;
	const getShares = (x: number, z: number): ReturnType<typeof getForestShares> => {
		const room = getRoom(x, z);

		if (room <= 0) {
			return getForestShares(room);
		}

		const slope = heights.getSlopeAt(x, z);

		return getForestShares(isBare(x, z, heights.getHeightAt(x, z), slope) ? RoomLowest : room, slope);
	};
	/** Whether the ground far away is drawn as crowns there, see `getForestLand` */
	const getFarTrees = (x: number, z: number): number => {
		const height = heights.getHeightAt(x, z);
		const slope = Math.hypot(
			heights.getHeightAt(x + HillStep, z) - heights.getHeightAt(x - HillStep, z),
			heights.getHeightAt(x, z + HillStep) - heights.getHeightAt(x, z - HillStep)
		) / (HillStep * 2);

		if (isBare(x, z, height, slope)) {
			return 0;
		}

		return getTile(x, z) ? getForestShares(getRoom(x, z), slope).trees : guessTrees(slope, height);
	};
	let forest: AroundForest = null;
	let isLateAsked = false;
	/** Pines, cypresses, mangroves ... (#1426): until they are here others stand in for them */
	const late: LateTrees = {
		isHere: false,
		want(): void {
			if (!isLateAsked) {
				isLateAsked = true;
				addLateTrees().catch(error => {
					console.warn('No trees of the high mountains, others stand in for them. Trying again', error);
					setTimeout(() => {
						isLateAsked = false;
						late.want();
					}, RetryAfter);
				});
			}
		}
	};
	const turn = new PlantTurn();

	const start = async (): Promise<void> => {
		const assets = await loadPlants();
		const phone = isPhone();
		const reaches = getReaches(assets.plants);
		// Which plant it will be is not known when its place is asked for
		const reach = Math.max(...Undergrowth.map(kind => reaches[kind] ?? 0)) * LargestUndergrowth;

		const made = ForestParts.createForestAround(THREE, TSL, {
			assets,
			seed: Seed,
			sun: context.sun,
			// The alpha of the picture is the share of the sky's light (#281)
			coverage: false,
			origin: [context.pivot.x, context.pivot.y],
			height: (x, z) => heights.getHeightAt(x, z),
			trees: (x, z) => getShares(x, z).trees,
			plants: (x, z) => {
				const share = getShares(x, z).plants;

				return share > 0 && occupied.mayStand('woodPlant', x, z, reach) ? share : 0;
			},
			edge: (x, z) => getForestShares(getRoom(x, z)).edge,
			mix: createForestMix(getTile, TileSize, late),
			spacings: config.woods.spacings,
			ready: (x0, z0, x1, z1) => {
				if (turn.isOver || !heights.isKnown((x0 + x1) / 2, (z0 + z1) / 2) || !snow.isKnown((x0 + x1) / 2, (z0 + z1) / 2)) {
					return false;
				}

				// A square on the seam is planted again when the other tile arrives
				const corners = [getTile(x0, z0), getTile(x1, z0), getTile(x0, z1), getTile(x1, z1)];

				if (corners.some(tile => tile?.forestRoom && !occupied.isPrepared(tile))) {
					return false;
				}

				return corners.some(tile => tile) &&
					corners.reduce((sum, tile) => sum * 65536 + (tile ? tile.localId + 1 : 0), 0) + heights.cutVersion;
			},
			levels: phone ? [16, 48, CrownsFrom[1]] : [30, 85, CrownsFrom[1]],
			underLevels: phone ? [6, 16, 34] : [11, 26, 58],
			most: phone ? [12000, 16000] : [26000, 26000],
			distant: {
				...(phone ? PhoneDistant : Distant),
				trees: getFarTrees,
				ready: (x0: number, z0: number, x1: number, z1: number) => (
					!turn.isOver && heights.isKnown((x0 + x1) / 2, (z0 + z1) / 2) && snow.isKnown((x0 + x1) / 2, (z0 + z1) / 2) &&
					(getTile((x0 + x1) / 2, (z0 + z1) / 2)?.localId ?? -1) + 2 + heights.cutVersion
				)
			},
			apart: context.hasParts,
			// Leaves lie several deep: their light is worked out for the nearest alone (#1493). A phone would rather not have all the corners twice.
			// ?depthfirst=0 to compare
			depthFirst: config.woods.depthFirst && context.hasParts && !phone && new URLSearchParams(location.search).get('depthfirst') !== '0',
			depthLift: DepthLift,
			...turn.options
		});

		// The shaders are made on the side, and the first picture with the woods does not wait for them
		for (const mesh of made.object.children) {
			mesh.visible = true;
			mesh.geometry.instanceCount = 1;
		}

		await context.warmup.prepare(made.object);
		forest = made;
		forest.groups.forEach(limitShadows);
		context.quality.onChange(({forest: share}) => forest.setAmount(phone ? share * 0.6 : share));
		context.scene.add(forest.object);
		const trunks: Record<string, number> = config.woods.trunks;
		const widest = Math.max(TrunkHalf, ...Object.values(trunks)) * LargestTree;

		systemManager.getSystem(ControlsSystem).collision.getTrunks = (x, z, reach): {x: number; z: number; radius: number}[] => {
			const far = reach + widest;

			return forest.rules.big(x - far, z - far, x + far, z + far)
				.map(tree => ({x: tree.x, z: tree.z, radius: (trunks[tree.kind] ?? TrunkHalf) * tree.scale}));
		};
	};

	const addLateTrees = async (): Promise<void> => {
		const assets = await loadLateTrees();
		const groups = await forest.add(assets, async object => {
			await context.warmup.prepare(object);
			late.isHere = true;
		});

		groups.forEach(limitShadows);
	};

	/** Each shadow map draws only the trees that stand within it */
	const limitShadows = (group: ForestGroup): void => throwShadows(group, (kind, shadowCamera) => {
		const {lights, breaks, maxFar} = context.shadows;
		const map = lights.findIndex(({shadow}: any) => shadow.camera === shadowCamera);
		const [from, to] = [map > 0 ? breaks[map - 1] * maxFar : 0, (breaks[map] ?? 1) * maxFar + ShadowLength];
		// What has branches stands close to the camera, and no tree farther than the last
		const isEmpty = from > (kind === 'near' ? CrownsFrom[1] / 4 : CrownsFrom[1]);

		return isEmpty ? 0 : to * 1.2;
	});

	const tryToStart = (): void => {
		start().catch(error => {
			// Until then the crowns on the ground stand for the wood
			console.warn('No plants for the woods, trying again', error);
			setTimeout(tryToStart, RetryAfter);
		});
	};

	tryToStart();

	return {
		update(deltaTime: number): void {
			if (!forest) {
				return;
			}

			forest.object.visible = context.mapShare < 1;

			if (forest.object.visible) {
				const body = systemManager.getSystem(ControlsSystem).body;

				// Behind the person the camera stands in the leaves: those between the two are left out
				forest.uniforms.clear.value = getLeafClear(body?.cameraDistance);
				forest.setOrigin(context.pivot.x, context.pivot.y);
				turn.begin();
				forest.update(deltaTime, context.camera);
			}
		},
		addTile(tile: Tile): void {
			tiles.set(toKey(tile.position.x + TileSize / 2, tile.position.z + TileSize / 2), tile);
		},
		removeTile(tile: Tile): void {
			tiles.delete(toKey(tile.position.x + TileSize / 2, tile.position.z + TileSize / 2));
		}
	};
}
