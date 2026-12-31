import * as THREE from 'three/webgpu';
import ResourceLoader from "~/app/world/ResourceLoader";
import ControlsSystem from "~/app/systems/ControlsSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import TileSystem from "~/app/systems/TileSystem";
import Config from "~/app/Config";
import MathUtils from "~/lib/math/MathUtils";
import {BridgeSegment, buildDecks, DeckIndex, getParapetSpans, getPlacesBeyond, getSides, PieceFlags} from "~/lib/tile-processing/tile3d/bridges";
import {getRailSpan} from "~/lib/tile-processing/tile3d/footbridges";
import getFootbridgeRules from "~/app/world/footbridgeRules";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import config from "~/resources/config.json";

// Decks, parapets and piers of the bridges (#686). Built here and not with the tiles: a bridge runs over many of them.
// Those for cars are off unless `bridges.on` of config.json or `?bridges`: what drives and what strays on the ground still go
// below. Those for people (#1160) have a switch of their own, `footbridgeRules.ts`

/** Meters around the camera whose tiles get decks */
const Within = 1500;
/** Seconds between two looks for new tiles or heights */
const Every = 1;
const Slab = 0.8;
const Parapet = 1;
/** A deck this far above its ramp's foot gets parapets; lower, one steps on and off from the side */
const ParapetFrom = 0.6;
const PierHalf = 0.9;
/** The same of a footbridge, in meters. `RailFrom`: somebody would fall that far without a railing */
const FootSlab = 0.25;
const RailHeight = 1.1;
const RailFrom = 0.6;
const HandrailHalf = 0.05;
const PostHalf = 0.15;
/** Higher than this over the ground a footbridge stands on piers, and over water on none: the big ones hang */
const LowDeck = 3;

/** `size`: meters one picture covers */
interface Shape {positions: number[]; uvs: number[]; size: number}

/** What it is made of: the picture, its color and size. The railing is seen through */
const Looks = {
	road: {picture: 'asphaltDiffuse', color: 0xbbbbbb, size: 6},
	stone: {picture: 'concreteDiffuse', color: 0xdddddd, size: 6},
	wood: {picture: 'woodRoadDiffuse', color: 0xb9b2a8, size: 2.4},
	rail: {picture: 'metalFenceDiffuse', color: 0xffffff, size: 1.8}
};
type Look = keyof typeof Looks;
const LookNames = Object.keys(Looks) as Look[];

/** Two triangles; u and v in meters, seen from the side that goes round counterclockwise */
function addQuad(shape: Shape, corners: number[][], uv: number[][]): void {
	for (const i of [0, 1, 2, 0, 2, 3]) {
		shape.positions.push(...corners[i]);
		shape.uvs.push(uv[i][0] / shape.size, uv[i][1] / shape.size);
	}
}

function createMaterial(look: Look, images: Map<string, HTMLImageElement>): any {
	const {picture, color} = Looks[look];
	const map = new THREE.Texture(images.get(picture) ?? ResourceLoader.get(picture));

	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.anisotropy = 4;
	map.needsUpdate = true;

	return new THREE.MeshStandardNodeMaterial({map, color, roughness: 0.95, side: THREE.DoubleSide, alphaTest: look === 'rail' ? 0.4 : 0});
}

export default function createBridges(context: ThreeContext): ThreePart {
	const hasRoads = config.bridges.on || new URLSearchParams(location.search).has('bridges');
	const footRules = getFootbridgeRules(location.search);

	if (!hasRoads && !footRules) {
		return {};
	}

	const {systemManager} = context;
	const rules = config.bridges;
	const group = new THREE.Group();
	const materials: Map<Look, any> = new Map();
	// A phone keeps no picture once it has been handed out: whoever wants it has to be there before it comes
	const images: Map<string, HTMLImageElement> = new Map();
	let index = new DeckIndex();
	let walls: any[] = [];
	let signature = '';
	let shape = 0;
	let wait = 0;
	let isListening = false;

	context.world.add(group);

	for (const look of LookNames.filter(name => name === 'stone' || (name === 'road' ? hasRoads : footRules))) {
		const {picture} = Looks[look];

		ResourceLoader.onImageLoad(picture, image => {
			images.set(picture, image);

			const map = materials.get(look)?.map;

			if (map) {
				map.dispose();
				map.image = image;
				map.needsUpdate = true;
			}
		}, true);
	}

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
		const shapes = Object.fromEntries(LookNames.map(name => [name, {positions: [], uvs: [], size: Looks[name].size}])) as Record<Look, Shape>;
		const {road, stone} = shapes;
		// the grid of walls is one tile wide: the parapets go by tile
		const parapets: Map<string, number[]> = new Map();
		const size = Config.TileSize;
		const at = (x: number, y: number, z: number): number[] => [x - origin.x, y, z - origin.z];
		let run = 0;

		/** From a place on the edge of a deck to the next, so high that nobody gets over it */
		const addWall = ([px0, y0, pz0]: number[], [px1, y1, pz1]: number[], top: number): void => {
			const cx = Math.floor((px0 + px1) / 2 / size) * size;
			const cz = Math.floor((pz0 + pz1) / 2 / size) * size;
			const key = `${cx} ${cz}`;

			if (!parapets.has(key)) {
				parapets.set(key, []);
			}

			for (const [x, y, z] of [[px0, y0, pz0], [px1, y1, pz1], [px1, y1 + top, pz1], [px0, y0, pz0], [px1, y1 + top, pz1], [px0, y0 + top, pz0]]) {
				parapets.get(key).push(x - cx, y, z - cz);
			}
		};

		/** Four sides from below the ground up to the deck */
		const addPier = (px: number, pz: number, ground: number, top: number, half: number): void => {
			const r = half * scale;
			const ring = [[-r, -r], [r, -r], [r, r], [-r, r]];

			ring.forEach(([dx, dz], i) => {
				const [ex, ez] = ring[(i + 1) % 4];

				addQuad(stone, [at(px + dx, ground - 3 * scale, pz + dz), at(px + ex, ground - 3 * scale, pz + ez), at(px + ex, top, pz + ez), at(px + dx, top, pz + dz)],
					[[0, 0], [half * 2, 0], [half * 2, (top - ground) / scale], [0, (top - ground) / scale]]);
			});
		};

		const addFootbridge = (segment: BridgeSegment): void => {
			const {ax, ay, az, bx, by, bz, half, flags, groundA, groundB} = segment;
			const length = Math.hypot(bx - ax, bz - az);
			const [[sax, saz], [sbx, sbz]] = getSides(segment);
			const [ya, yb] = [ay + 0.06 * scale, by + 0.06 * scale];
			const slab = FootSlab * scale;
			const [u0, u1, wide] = [run / scale, (run + length) / scale, half * 2 / scale];
			const deck = shapes[flags & PieceFlags.Wood ? 'wood' : 'stone'];
			const left = [at(ax - sax, ya, az - saz), at(bx - sbx, yb, bz - sbz)];
			const right = [at(ax + sax, ya, az + saz), at(bx + sbx, yb, bz + sbz)];
			const lower = ([x, y, z]: number[]): number[] => [x, y - slab, z];

			// The planks lie across
			addQuad(deck, [left[0], right[0], right[1], left[1]], [[u0, 0], [u0, wide], [u1, wide], [u1, 0]]);
			addQuad(deck, [left[0], left[1], right[1], right[0]].map(lower), [[u0, 0], [u1, 0], [u1, wide], [u0, wide]]);

			const [middleX, middleZ] = [(ax + bx) / 2, (az + bz) / 2];
			const isWet = collision.isWet(middleX, middleZ);
			const rail = isWet ? [0, 1] : getRailSpan(ay - groundA, by - groundB, RailFrom * scale);

			for (const side of [1, -1]) {
				const [a, b] = side === 1 ? right : left;

				addQuad(deck, [lower(a), lower(b), b, a], [[u0, 0], [u1, 0], [u1, FootSlab], [u0, FootSlab]]);

				// none where another deck joins
				for (const [start, end] of rail ? getParapetSpans(index, segment, side, scale) : []) {
					const [from, to] = [Math.max(start, rail[0]), Math.min(end, rail[1])];

					if (from >= to) {
						continue;
					}

					const [low, high] = [from, to].map(t => a.map((v, i) => v + (b[i] - v) * t));
					const [v0, v1] = [from, to].map(t => u0 + (u1 - u0) * t);
					const top = RailHeight * scale;

					addQuad(shapes.rail, [low, high, [high[0], high[1] + top, high[2]], [low[0], low[1] + top, low[2]]],
						[[v0, 0], [v1, 0], [v1, Looks.rail.size], [v0, Looks.rail.size]]);
					// The bars are too thin to be seen from afar, the handrail on them is not
					const [outX, outZ] = [(bz - az) / length * HandrailHalf * scale, -(bx - ax) / length * HandrailHalf * scale];
					const beam = [low, high].flatMap(([x, y, z]) => [1, -1].map(d => [x + outX * d, y + top, z + outZ * d]));

					addQuad(deck, [beam[0], beam[1], beam[3], beam[2]], [[v0, 0], [v0, HandrailHalf * 2], [v1, HandrailHalf * 2], [v1, 0]]);

					for (const edge of [0, 1]) {
						const [c, d] = [beam[edge], beam[edge + 2]];

						addQuad(deck, [[c[0], c[1] - HandrailHalf * scale, c[2]], [d[0], d[1] - HandrailHalf * scale, d[2]], d, c],
							[[v0, 0], [v1, 0], [v1, HandrailHalf], [v0, HandrailHalf]]);
					}

					addWall([low[0] + origin.x, low[1], low[2] + origin.z], [high[0] + origin.x, high[1], high[2] + origin.z], top);
				}
			}

			const top = (ya + yb) / 2 - slab;
			const ground = (groundA + groundB) / 2;
			const isLow = top - ground < LowDeck * scale;
			const spacing = (isLow ? footRules.postEvery : footRules.pierEvery) * scale;

			if (Math.floor(run / spacing) !== Math.floor((run + length) / spacing) && top - ground > 0.2 * scale && (isLow || !isWet) &&
				!index.getHeights(middleX, middleZ, segment).some(h => h < top - scale)) {
				addPier(middleX, middleZ, ground, top, PostHalf * (isLow ? 1 : 2));
			}

			run += length;
		};

		for (const segment of segments) {
			if (segment.flags & PieceFlags.Foot) {
				addFootbridge(segment);
				continue;
			}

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
					addWall([px0, y0, pz0], [px1, y1, pz1], top);
				}
			}

			const spacing = rules.pierEvery * scale;

			// a pier at every so many meters of the way through the segments
			if (Math.floor(run / spacing) !== Math.floor((run + length) / spacing)) {
				const [px, pz] = [(ax + bx) / 2, (az + bz) / 2];
				const top = (ay + by) / 2 - slab;
				const ground = heights.getHeightGlobalInterpolated(px, pz, true);
				// not through a deck below
				const isFree = !index.getHeights(px, pz, segment).some(h => h < top - scale);

				if (ground !== null && top - ground > 1.5 * scale && isFree) {
					addPier(px, pz, ground, top, PierHalf);
				}
			}

			run += length;
		}

		for (const look of LookNames) {
			const shape = shapes[look];

			if (!shape.positions.length) {
				continue;
			}

			if (!materials.has(look)) {
				materials.set(look, createMaterial(look, images));
				// most pictures of the ground only come once somebody asks for them
				ResourceLoader.request(Looks[look].picture);
			}

			const geometry = new THREE.BufferGeometry();

			geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(shape.positions), 3));
			geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(shape.uvs), 2));
			geometry.computeVertexNormals();
			geometry.computeBoundingSphere();

			const mesh = new THREE.Mesh(geometry, materials.get(look));

			mesh.position.set(origin.x, 0, origin.z);
			mesh.castShadow = look !== 'rail';
			mesh.receiveShadow = true;
			group.add(mesh);
		}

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
			const loaded = [...systemManager.getSystem(TileSystem).tiles.values()].filter(tile => tile.extrudedMesh);
			const near = loaded.filter(tile =>
				tile.bridges?.length && Math.hypot(tile.position.x - camera.x, tile.position.z - camera.z) < Within
			);
			const terrain = systemManager.getSystem(TerrainSystem);
			const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(camera.x, camera.z).lat);
			const pieces = near.map(tile => ({x: tile.position.x, z: tile.position.z, pieces: tile.bridges}));
			const getKey = (px: number, pz: number): string => `${Math.floor(px / Config.TileSize + 0.001)} ${Math.floor(pz / Config.TileSize + 0.001)}`;
			const there = new Set(loaded.map(tile => getKey(tile.position.x, tile.position.z)));
			// a footbridge that ends at the edge of its tile waits for the tile next to it
			const missing = footRules ? pieces.flatMap(tile => getPlacesBeyond(tile, scale)).filter(place => !there.has(getKey(...place))).length : 0;
			const now = near.map(tile => tile.localId).join() + ` ${missing}` +
				` ${terrain.areaLoaders.height0.loadedCount} ${terrain.areaLoaders.height1.loadedCount}`;

			if (now === signature) {
				return;
			}

			signature = now;

			const getGround = (px: number, pz: number): number | null => terrain.terrainHeightProvider.getHeightGlobalInterpolated(px, pz, true);
			const segments = [
				...hasRoads ? buildDecks(pieces, getGround, rules, scale) : [],
				...footRules ? buildDecks(pieces, getGround, rules, scale, {rules: footRules, isLoaded: (px, pz) => there.has(getKey(px, pz))}) : []
			];
			// Heights come in for all the map around, and mostly nothing changes here
			const sum = segments.reduce((all, s) => (all * 31 + s.ax + s.az + s.ay * 7 + s.by * 11 + s.groundA * 13 + s.groundB * 17) % 1e9, segments.length);

			if (sum === shape) {
				return;
			}

			shape = sum;
			build(segments, scale);
		}
	};
}
