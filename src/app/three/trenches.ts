import * as THREE from 'three/webgpu';
import Tile from "~/app/objects/Tile";
import ControlsSystem from "~/app/systems/ControlsSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import Config from "~/app/Config";
import MathUtils from "~/lib/math/MathUtils";
import {drawOpening, findTriangle, OpeningReach, OpeningStep} from "~/app/three/openingPicture";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {TrenchDepth} from "~/lib/tile-processing/tile3d/trenches";
import getMapmoor from "~/lib/mapmoor";
import type {OpenedBuilding} from "~/app/world/interiors/openBuilding";

interface Trench {
	tile: Tile;
	triangles: Float32Array;
	/** Of the triangles, in the tile */
	box: [x0: number, z0: number, x1: number, z1: number];
}

/** One that is deeper is not climbed into: a channel (mapmoor#171). Meters */
const ClimbDepth = 1;
/** So far over the edge of what covers a ditch one still steps down. Meters: about half a cell of the map of water */
const UnderEdge = 0.6;

/** Whether the ditch is seen there: a road that goes over it is walked on (mapmoor#171). By the same map that says where water is */
function isUncovered({water}: Tile, x: number, z: number, scale: number): boolean {
	const {readWaterMap} = getMapmoor();
	const reach = UnderEdge * scale;

	return !water || [[0, 0], [reach, 0], [-reach, 0], [0, reach], [0, -reach]].some(([dx, dz]) => readWaterMap(water, x + dx, z + dz));
}

/** Where the bed has a height of its own, and is not as deep below the land everywhere (mapmoor#214) */
function getOwnBed({trenches: t, trenchBeds: beds}: Tile, found: number, x: number, z: number): number | null {
	if (!beds || isNaN(beds[found * 3])) {
		return null;
	}

	const [ax, az, bx, bz, cx, cz] = t.subarray(found * 6, found * 6 + 6);
	const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
	const b = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
	const c = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;

	return beds[found * 3] * (1 - b - c) + beds[found * 3 + 1] * b + beds[found * 3 + 2] * c;
}

/** The floor of an open house with land above it (mapmoor#69), x and z of each corner in the tile */
function getFloorTriangles({floor}: OpenedBuilding): Float32Array {
	return new Float32Array(floor.flatMap(triangle => triangle.flatMap(([x, z]) => [x, z])));
}

/**
 * Opens the land above the ditches around the camera (#1156), and lets whoever walks there step down into them. The walls and the water
 * come with the ground of the tile. Where no ditch is near the land has its usual material, which knows nothing of openings
 * Without `openableLand` ditches stay flat
 * The same for the floor of an open house on a slope whose ground floor is level with the street and lower than the land
 * behind it (mapmoor#69): the land would come up through the room. Nobody steps down there, the floor is stood on
 */
export default function createTrenches({camera, pivot, materials, view, warmup, systemManager, openableLand: land}: ThreeContext): ThreePart {
	const trenches: Map<Tile, Trench> = new Map();
	/** Every tile there is, for the houses opened in it */
	const tiles: Set<Tile> = new Set();
	const floorTriangles: WeakMap<OpenedBuilding, Float32Array> = new WeakMap();
	/** Open houses near the camera with land above their floor, as they were when the picture was drawn */
	let houses: {tile: Tile; interior: OpenedBuilding}[] = [];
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

	/** The bed, in map units, of a ditch one can climb in and out of, or of a deeper one. Asked for everybody in the street */
	const getBed = (x: number, z: number, isPit: boolean): number | null => {
		for (const {tile, triangles, box} of trenches.values()) {
			const [localX, localZ] = [x - tile.position.x, z - tile.position.z];
			const found = localX > box[0] && localX < box[2] && localZ > box[1] && localZ < box[3] ? findTriangle(triangles, localX, localZ) : -1;

			if (found >= 0) {
				const depth = tile.trenchDepths?.[found] ?? TrenchDepth;
				const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
				const ground = systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(x, z, true);

				const own = getOwnBed(tile, found, localX, localZ);

				// A canal is never climbed into, also where the land beside it is low
				return ground === null || (own !== null || depth > ClimbDepth) !== isPit || !isUncovered(tile, localX, localZ, scale) ? null :
					own ?? ground - depth * scale;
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

		for (const {tile: {position}, interior} of houses) {
			if (!floorTriangles.has(interior)) {
				floorTriangles.set(interior, getFloorTriangles(interior));
			}

			isNear = drawOpening(data, floorTriangles.get(interior), position.x - x + OpeningReach, position.z - z + OpeningReach) || isNear;
		}

		picture.needsUpdate = true;
	};

	/** Whether the open houses near here are others than those in the picture */
	const findHouses = (x: number, z: number): boolean => {
		const found: typeof houses = [];

		for (const tile of tiles) {
			const {position} = tile;

			if (x + OpeningReach < position.x || x - OpeningReach > position.x + Config.TileSize ||
				z + OpeningReach < position.z || z - OpeningReach > position.z + Config.TileSize) {
				continue;
			}

			for (const interior of tile.interiors ?? []) {
				if (interior.landAbove) {
					found.push({tile, interior});
				}
			}
		}

		const isChanged = found.length !== houses.length || found.some(({interior}, i) => interior !== houses[i].interior);

		houses = found;

		return isChanged;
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
			if (!land) {
				return;
			}

			const [x, z] = [camera.position.x + pivot.x, camera.position.z + pivot.y].map(v => Math.round(v / OpeningStep) * OpeningStep);

			if (findHouses(x, z)) {
				// drawn again, also when the last one has gone
				drawn = {x: NaN, z: NaN};

				if (houses.length && !open) {
					prepare();
				}
			}

			if (trenches.size === 0 && houses.length === 0 && !drawn) {
				return;
			}

			if (drawn?.x !== x || drawn.z !== z) {
				drawn = {x, z};
				drawPicture(x, z);
			}

			const isOn = isNear && isReady;

			opening.corner.value.set(x - OpeningReach - pivot.x, z - OpeningReach - pivot.y);
			opening.isOn.value = isOn ? 1 : 0;
			land.material = isOn ? open : plain;

			if (trenches.size === 0 && houses.length === 0) {
				drawn = null;
			}
		},
		addTile: (tile: Tile): void => {
			const triangles = tile.trenches;

			if (land) {
				tiles.add(tile);
			}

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
					systemManager.getSystem(ControlsSystem).collision.beds.push((x, z) => getBed(x, z, false));
					systemManager.getSystem(ControlsSystem).collision.pits.push((x, z) => getBed(x, z, true));
				}

				if (!open) {
					prepare();
				}
			}
		},
		removeTile: (tile: Tile): void => {
			tiles.delete(tile);

			if (trenches.delete(tile)) {
				drawn = {x: NaN, z: NaN};
			}
		}
	};
}
