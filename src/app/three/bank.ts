import '../../../partmoor/forest.js';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import Config from "~/app/Config";
import Tile from "~/app/objects/Tile";
import plants from "~/app/objects/models/plantList";
import TerrainSystem from "~/app/systems/TerrainSystem";
import BankGrowth from "~/app/three/bankGrowth";
import {isPhone} from "~/app/three/engineChoice";
import LandCover, {drawLand} from "~/app/three/landCover";
import {ThreeContext, ThreePart} from "~/app/three/parts";
import loadPlantAssets from "~/app/three/plantAssets";

/** The land of tiles nearer than this is known in detail, that of tiles much farther is forgotten. Meters */
const LandReach = 260;
/** At each level of the picture's quality: a share of everything that grows and lies there */
const Amounts = [1, 0.85, 0.6, 0.35];
/** A shadow map this wide shows no blade of grass. Meters */
const WidestShadow = 260;

/** The slopes beside roads (#297): long grass over the kerb, shrubs and stones that lie half in the earth. Three draw calls */
export default function createBank(context: ThreeContext): ThreePart {
	const {scene, pivot, sun, quality, warmup, work, systemManager} = context;
	const heights = systemManager.getSystem(TerrainSystem).terrainHeightProvider;
	const getHeight = (x: number, z: number): number => heights.getHeightGlobalInterpolated(x, z, true);
	const height = (x: number, z: number): number => getHeight(x, z) ?? 0;
	const land = new LandCover(getHeight);
	const growth = new BankGrowth(land, height);
	const tiles: Map<Tile, boolean> = new Map();
	const middle = ({position}: Tile): [number, number] => [position.x + Config.TileSize / 2, position.z + Config.TileSize / 2];
	const groves: PartmoorGrove[] = [];
	const rules = Partmoor.bankRules({
		seed: 297,
		// the sun of `outdoor` is strong
		light: 0.74,
		height,
		cover: (x, z) => growth.getCover(x, z),
		edge: (x, z) => land.getRoadDistance(x, z),
		dry: (_x, _z, y) => growth.getDryness(y)
	});

	const add = async (kinds: Record<string, string[]>, options: Record<string, unknown>): Promise<void> => {
		const grove = Partmoor.createForestAround(THREE, TSL, {
			assets: await loadPlantAssets(kinds),
			height,
			sun,
			lean: true,
			sink: 0,
			farShadow: false,
			// the light keeps something else in the alpha of the picture
			coverage: false,
			buildMs: 1.5,
			origin: [pivot.x, pivot.y],
			ready: (x0: number, z0: number, x1: number, z1: number) =>
				land.getState((x0 + x1) / 2, (z0 + z1) / 2, performance.now()),
			...options
		});

		grove.uniforms.glow.value = 0.45;
		limitShadows(grove);
		await warmup.prepare(grove.object);
		scene.add(grove.object);
		groves.push(grove);
		quality.onChange((_, index) => grove.setAmount(Amounts[index]));
	};
	const near = isPhone() ? 0.65 : 1;
	const reach = (...levels: number[]): number[] => levels.map(level => level * near);
	const failed = (e: unknown): void => console.error('Nothing grows on the banks', e);

	add(plants.bank.plants, {
		rules: rules.plants, levels: reach(18, 48, 130), underLevels: reach(9, 19, 36), most: [16000, 14000], sway: 1.3
	}).catch(failed);
	add(plants.bank.stones, {
		rules: rules.stones, solid: true, sway: 0, levels: reach(14, 40, 120), underLevels: reach(6, 14, 34), most: [8000]
	}).catch(failed);

	/** The land of the tiles around the camera, one after the other in spare time */
	const updateLand = (): void => {
		const {x, z} = context.camera.position;

		for (const [tile, isKnown] of tiles) {
			const [north, east] = middle(tile);
			const distance = Math.max(Math.abs(north - pivot.x - x), Math.abs(east - pivot.y - z)) - Config.TileSize / 2;

			if (!isKnown && distance < LandReach) {
				tiles.set(tile, true);
				work.add(function *() {
					const {positionBuffer, textureIdBuffer} = tile.projectedMesh.data;
					const cells = yield *drawLand(tile.terrainMaskMesh.vertices, positionBuffer, textureIdBuffer);

					if (tiles.has(tile)) {
						land.setTile(north, east, tile.localId, cells);
					}
				}, {order: distance, key: `land${tile.localId}`});
			} else if (isKnown && distance > LandReach + Config.TileSize) {
				tiles.set(tile, false);
				work.drop(`land${tile.localId}`);
				land.removeTile(north, east);
			}
		}
	};

	return {
		addTile: (tile): void => {
			tiles.set(tile, false);
		},
		removeTile: (tile): void => {
			tiles.delete(tile);
			work.drop(`land${tile.localId}`);
			land.removeTile(...middle(tile));
		},
		update: (deltaTime): void => {
			updateLand();
			growth.setPivot(pivot.x, pivot.y);

			for (const grove of groves) {
				grove.object.visible = context.mapShare < 1;
				grove.setOrigin(pivot.x, pivot.y);
				grove.update(deltaTime, context.camera);
			}
		}
	};
}

/** What stands first in the buffers is nearest: each shadow map draws only as many as it can show */
function limitShadows({near, within}: PartmoorGrove): void {
	const {geometry} = near;
	let all = 0;

	near.onBeforeShadow = (_renderer: any, _object: any, _camera: any, shadowCamera: any): void => {
		const width = shadowCamera.right - shadowCamera.left;

		all = geometry.instanceCount;
		geometry.instanceCount = width > WidestShadow ? 0 : Math.min(all, within(width).near);
	};
	near.onAfterShadow = (): void => {
		geometry.instanceCount = all;
	};
}
