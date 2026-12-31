import * as THREE from 'three/webgpu';
import ResourceLoader from "~/app/world/ResourceLoader";
import ControlsSystem from "~/app/systems/ControlsSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import TileSystem from "~/app/systems/TileSystem";
import Config from "~/app/Config";
import MathUtils from "~/lib/math/MathUtils";
import {BridgeSegment, buildDecks, DeckIndex, getParapetSpans} from "~/lib/tile-processing/tile3d/bridges";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import config from "~/resources/config.json";

// Decks, parapets and piers of the bridges (#686). Built here and not with the tiles: a bridge runs over many of them.
// Off unless `bridges.on` of config.json or `?bridges`: what drives and what strays on the ground still go below

/** Meters around the camera whose tiles get decks */
const Within = 1500;
/** Seconds between two looks for new tiles or heights */
const Every = 1;
const Slab = 0.8;
const Parapet = 1;
/** A deck this far above its ramp's foot gets parapets; lower, one steps on and off from the side */
const ParapetFrom = 0.6;
const PierHalf = 0.9;
/** Meters one picture covers */
const PictureSize = 6;

interface Shape {positions: number[]; uvs: number[]}

/** Two triangles; u and v in meters, seen from the side that goes round counterclockwise */
function addQuad(shape: Shape, corners: number[][], uv: number[][]): void {
	for (const i of [0, 1, 2, 0, 2, 3]) {
		shape.positions.push(...corners[i]);
		shape.uvs.push(uv[i][0] / PictureSize, uv[i][1] / PictureSize);
	}
}

function createMaterial(name: string, color: number): any {
	const map = new THREE.Texture(ResourceLoader.get(name));

	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.anisotropy = 4;
	map.needsUpdate = true;

	return new THREE.MeshStandardNodeMaterial({map, color, roughness: 0.95, side: THREE.DoubleSide});
}

export default function createBridges(context: ThreeContext): ThreePart {
	if (!config.bridges.on && !new URLSearchParams(location.search).has('bridges')) {
		return {};
	}

	const {systemManager} = context;
	const rules = config.bridges;
	const group = new THREE.Group();
	let materials: any[] = null;
	let index = new DeckIndex();
	let walls: any[] = [];
	let signature = '';
	let wait = 0;
	let isListening = false;

	context.world.add(group);

	const build = (segments: BridgeSegment[], scale: number): void => {
		const collision = systemManager.getSystem(ControlsSystem).collision;
		const heights = systemManager.getSystem(TerrainSystem).terrainHeightProvider;

		index = new DeckIndex(segments);
		group.children.forEach((mesh: any) => mesh.geometry.dispose());
		group.clear();
		walls.forEach(wall => collision.solids.splice(collision.solids.indexOf(wall), 1));
		walls = [];

		if (!segments.length) {
			return;
		}

		const origin = {x: segments[0].ax, z: segments[0].az};
		const road: Shape = {positions: [], uvs: []};
		const stone: Shape = {positions: [], uvs: []};
		// the grid of walls is one tile wide: the parapets go by tile
		const parapets: Map<string, number[]> = new Map();
		const size = Config.TileSize;
		const at = (x: number, y: number, z: number): number[] => [x - origin.x, y, z - origin.z];
		let run = 0;

		for (const segment of segments) {
			const {ax, ay, az, bx, by, bz, half, riseA, riseB} = segment;
			const length = Math.hypot(bx - ax, bz - az);
			const [sx, sz] = [-(bz - az) / length * half, (bx - ax) / length * half];
			// a little above the ground where the ramp begins, so that neither shows through the other
			const [ya, yb] = [ay + 0.06 * scale, by + 0.06 * scale];
			const slab = Slab * scale;
			const along = [run / scale, (run + length) / scale];
			const wide = half * 2 / scale;

			addQuad(road, [at(ax - sx, ya, az - sz), at(ax + sx, ya, az + sz), at(bx + sx, yb, bz + sz), at(bx - sx, yb, bz - sz)],
				[[0, along[0]], [wide, along[0]], [wide, along[1]], [0, along[1]]]);
			addQuad(stone, [at(ax - sx, ya - slab, az - sz), at(bx - sx, yb - slab, bz - sz), at(bx + sx, yb - slab, bz + sz), at(ax + sx, ya - slab, az + sz)],
				[[0, along[0]], [0, along[1]], [wide, along[1]], [wide, along[0]]]);

			for (const side of [1, -1]) {
				const [x0, z0, x1, z1] = [ax + sx * side, az + sz * side, bx + sx * side, bz + sz * side];

				addQuad(stone, [at(x0, ya - slab, z0), at(x1, yb - slab, z1), at(x1, yb, z1), at(x0, ya, z0)],
					[[along[0], 0], [along[1], 0], [along[1], Slab], [along[0], Slab]]);

				if (Math.max(riseA, riseB) < ParapetFrom * scale) {
					continue;
				}

				const top = Parapet * scale;

				// none where another deck joins
				for (const [from, to] of getParapetSpans(index, segment, side, scale)) {
					const [px0, pz0, px1, pz1] = [x0 + (x1 - x0) * from, z0 + (z1 - z0) * from, x0 + (x1 - x0) * to, z0 + (z1 - z0) * to];
					const [y0, y1] = [ay + (by - ay) * from, ay + (by - ay) * to];
					const [low0, low1] = [y0 + 0.06 * scale, y1 + 0.06 * scale];
					const corners = [at(px0, low0, pz0), at(px1, low1, pz1), at(px1, low1 + top, pz1), at(px0, low0 + top, pz0)];
					const [u0, u1] = [along[0] + (along[1] - along[0]) * from, along[0] + (along[1] - along[0]) * to];

					addQuad(stone, corners, [[u0, 0], [u1, 0], [u1, Parapet], [u0, Parapet]]);

					const cx = Math.floor((px0 + px1) / 2 / size) * size;
					const cz = Math.floor((pz0 + pz1) / 2 / size) * size;
					const key = `${cx} ${cz}`;

					if (!parapets.has(key)) {
						parapets.set(key, []);
					}

					for (const [x, y, z] of [[px0, y0, pz0], [px1, y1, pz1], [px1, y1 + top, pz1], [px0, y0, pz0], [px1, y1 + top, pz1], [px0, y0 + top, pz0]]) {
						parapets.get(key).push(x - cx, y, z - cz);
					}
				}
			}

			const spacing = rules.pierEvery * scale;

			// a pier at every so many meters of the way through the segments
			if (Math.floor(run / spacing) !== Math.floor((run + length) / spacing)) {
				const [px, pz] = [(ax + bx) / 2, (az + bz) / 2];
				const top = (ay + by) / 2 - slab;
				const ground = heights.getHeightGlobalInterpolated(px, pz, true);
				const r = PierHalf * scale;
				// not through a deck below
				const isFree = !index.getHeights(px, pz, segment).some(h => h < top - scale);

				if (ground !== null && top - ground > 1.5 * scale && isFree) {
					const ring = [[-r, -r], [r, -r], [r, r], [-r, r]];

					ring.forEach(([dx, dz], i) => {
						const [ex, ez] = ring[(i + 1) % 4];

						addQuad(stone, [at(px + dx, ground - 3 * scale, pz + dz), at(px + ex, ground - 3 * scale, pz + ez), at(px + ex, top, pz + ez), at(px + dx, top, pz + dz)],
							[[0, 0], [PierHalf * 2, 0], [PierHalf * 2, (top - ground) / scale], [0, (top - ground) / scale]]);
					});
				}
			}

			run += length;
		}

		materials ??= [createMaterial('asphaltDiffuse', 0xbbbbbb), createMaterial('concreteDiffuse', 0xdddddd)];

		[road, stone].forEach((shape, i) => {
			const geometry = new THREE.BufferGeometry();

			geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(shape.positions), 3));
			geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(shape.uvs), 2));
			geometry.computeVertexNormals();
			geometry.computeBoundingSphere();

			const mesh = new THREE.Mesh(geometry, materials[i]);

			mesh.position.set(origin.x, 0, origin.z);
			mesh.castShadow = mesh.receiveShadow = true;
			group.add(mesh);
		});

		for (const [key, positions] of parapets) {
			const [x, z] = key.split(' ').map(Number);

			walls.push({position: {x, z}, extrudedMesh: {positions: new Float32Array(positions)}, instanceBuffers: new Map()});
		}

		collision.solids.push(...walls);
	};

	return {
		update(deltaTime: number): void {
			wait -= deltaTime;
			const collision = systemManager.getSystem(ControlsSystem)?.collision;

			if (wait > 0 || !collision) {
				return;
			}

			wait = Every;

			if (!isListening) {
				isListening = true;
				collision.decks.push((x, z) => index.getHeights(x, z));
			}

			const {x, z} = context.camera.position;
			const camera = {x: x + context.pivot.x, z: z + context.pivot.y};
			const near = [...systemManager.getSystem(TileSystem).tiles.values()].filter(tile =>
				tile.bridges?.length && Math.hypot(tile.position.x - camera.x, tile.position.z - camera.z) < Within
			);
			const terrain = systemManager.getSystem(TerrainSystem);
			const now = near.map(tile => tile.localId).join() +
				` ${terrain.areaLoaders.height0.loadedCount} ${terrain.areaLoaders.height1.loadedCount}`;

			if (now === signature || !ResourceLoader.get('asphaltDiffuse') || !ResourceLoader.get('concreteDiffuse')) {
				return;
			}

			signature = now;

			const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(camera.x, camera.z).lat);

			build(buildDecks(
				near.map(tile => ({x: tile.position.x, z: tile.position.z, pieces: tile.bridges})),
				(px, pz) => terrain.terrainHeightProvider.getHeightGlobalInterpolated(px, pz, true),
				rules, scale
			), scale);
		}
	};
}
