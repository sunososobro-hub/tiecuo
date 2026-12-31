import * as THREE from 'three/webgpu';
import Tile from "~/app/objects/Tile";
import ControlsSystem from "~/app/systems/ControlsSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import Config from "~/app/Config";
import MathUtils from "~/lib/math/MathUtils";
import {drawOpening, isInTriangles, OpeningReach, OpeningStep} from "~/app/three/openingPicture";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {TrenchDepth} from "~/lib/tile-processing/tile3d/trenches";

interface Trench {
	tile: Tile;
	triangles: Float32Array;
	/** Of the triangles, in the tile */
	box: [x0: number, z0: number, x1: number, z1: number];
}

/**
 * Opens the land above the ditches around the camera (#1156), and lets whoever walks there step down into them. The walls and the water
 * come with the ground of the tile. Where no ditch is near the land has its usual material, which knows nothing of openings
 * Without `openableLand` ditches stay flat
 */
export default function createTrenches({camera, pivot, materials, view, warmup, systemManager, openableLand: land}: ThreeContext): ThreePart {
	const trenches: Map<Tile, Trench> = new Map();
	const {opening} = view;
	const plain = land?.material;
	/** The place the picture was drawn for, in steps. Null after a change */
	let drawn: {x: number; z: number} = null;
	let isNear = false;
	let open: any = null;
	let isReady = false;
	let hasBeds = false;

	const findNear = (x: number, z: number, reach: number): Trench[] => [...trenches.values()].filter(({tile: {position}, box}) =>
		x + reach > position.x + box[0] && x - reach < position.x + box[2] && z + reach > position.z + box[1] && z - reach < position.z + box[3]);

	/** The bed, in map units. Asked for everybody in the street */
	const getBed = (x: number, z: number): number | null => {
		for (const {tile: {position}, triangles, box} of trenches.values()) {
			const [localX, localZ] = [x - position.x, z - position.z];

			if (localX > box[0] && localX < box[2] && localZ > box[1] && localZ < box[3] && isInTriangles(triangles, localX, localZ)) {
				const ground = systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(x, z, true);

				return ground === null ? null : ground - TrenchDepth * MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
			}
		}

		return null;
	};

	const drawPicture = (x: number, z: number): void => {
		const {picture} = opening;
		const {data} = picture.image;

		data.fill(0);
		isNear = false;

		for (const {tile: {position}, triangles} of findNear(x, z, OpeningReach)) {
			isNear = drawOpening(data, triangles, position.x - x + OpeningReach, position.z - z + OpeningReach) || isNear;
		}

		picture.needsUpdate = true;
	};

	/** Its shader is built when the first tile with a ditch comes, well before one stands beside it */
	const prepare = async (): Promise<void> => {
		open = materials.createTerrain(true);

		const sample = new THREE.Mesh(land.geometry, open);

		sample.frustumCulled = false;
		sample.receiveShadow = true;
		await warmup.prepare(sample);
		isReady = true;
	};

	return {
		update: (): void => {
			if (!land || trenches.size === 0 && !drawn) {
				return;
			}

			const [x, z] = [camera.position.x + pivot.x, camera.position.z + pivot.y].map(v => Math.round(v / OpeningStep) * OpeningStep);

			if (drawn?.x !== x || drawn.z !== z) {
				drawn = {x, z};
				drawPicture(x, z);
			}

			const isOn = isNear && isReady;

			opening.corner.value.set(x - OpeningReach - pivot.x, z - OpeningReach - pivot.y);
			opening.isOn.value = isOn ? 1 : 0;
			land.material = isOn ? open : plain;

			if (trenches.size === 0) {
				drawn = null;
			}
		},
		addTile: (tile: Tile): void => {
			const triangles = tile.trenches;

			if (!land || !triangles?.length) {
				return;
			}

			const box: Trench['box'] = [Infinity, Infinity, -Infinity, -Infinity];

			for (let i = 0; i < triangles.length; i += 2) {
				box[0] = Math.min(box[0], triangles[i]);
				box[1] = Math.min(box[1], triangles[i + 1]);
				box[2] = Math.max(box[2], triangles[i]);
				box[3] = Math.max(box[3], triangles[i + 1]);
			}

			// What lies beyond the edge is dug by the tile there
			const isOut = box[0] > Config.TileSize || box[1] > Config.TileSize || box[2] < 0 || box[3] < 0;

			if (!isOut) {
				trenches.set(tile, {tile, triangles, box});
				drawn = null;

				// The controls may come after the picture, a tile never does
				if (!hasBeds) {
					hasBeds = true;
					systemManager.getSystem(ControlsSystem).collision.beds.push(getBed);
				}

				if (!open) {
					prepare();
				}
			}
		},
		removeTile: (tile: Tile): void => {
			if (trenches.delete(tile)) {
				drawn = {x: NaN, z: NaN};
			}
		}
	};
}
