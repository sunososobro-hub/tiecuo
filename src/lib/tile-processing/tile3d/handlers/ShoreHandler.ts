import {CellSize} from "~/lib/earthworks/grid";
import {Corner, CutGeometry, cutInCell, isCellChanged} from "~/lib/tile-processing/tile3d/builders/earthworksCutter";
import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import Tile3DProjectedGeometry, {FarGeometry, ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import Tile3DProjectedGeometryBuilder from "~/lib/tile-processing/tile3d/builders/Tile3DProjectedGeometryBuilder";
import {Tile3DRingType} from "~/lib/tile-processing/tile3d/builders/Tile3DRing";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import {getRiverTriangles, getShoreTriangles, getTownMap, Point, Shores, WaterLine} from "~/lib/tile-processing/tile3d/shores";
import {getQuayEdges} from "~/lib/tile-processing/tile3d/quays";
import WaterFlow from "~/lib/tile-processing/tile3d/flow";
import roundCorners from "~/lib/tile-processing/tile3d/smoothShore";
import AABB3D from "~/lib/math/AABB3D";
import Vec2 from "~/lib/math/Vec2";
import Vec3 from "~/lib/math/Vec3";
import Config from "~/app/Config";

/** From 600 m on a square of the bank is 2 to 10 m wide instead of 1 to 5 (#948) */
const FarCoarser = 2;

interface Sheet {
	position: number[];
	distance: number[];
}

/** Streams, and the edge of all water on the tile with its bank: U is the distance to the water's edge, V how much of a town it is */
export default class ShoreHandler implements Handler {
	private mercatorScale: number = 1;

	/** @param flow null where all water stands still */
	public constructor(private readonly collection: VectorFeatureCollection, private readonly flow: WaterFlow = null) {
	}

	public setRoadGraph(): void {
	}

	public setMercatorScale(scale: number): void {
		this.mercatorScale = scale;
	}

	public getRequestedHeightPositions(): RequestedHeightParams {
		return null;
	}

	public getFeatures(): Tile3DFeature[] {
		const mapped: Point[][][] = this.collection.areas
			.filter(({descriptor}) => descriptor.type === 'water')
			.map(({rings}) => rings.map(({nodes}) => nodes.map(({x, y}): Point => [x, y])));
		const areas = this.round(mapped);
		const lines: WaterLine[] = this.collection.polylines
			.filter(({descriptor}) => descriptor.type === 'waterway')
			.map(({nodes, descriptor}) => ({
				points: roundCorners(nodes.map(({x, y}): Point => [x, y]), false, this.mercatorScale),
				halfWidth: descriptor.width / 2 * this.mercatorScale
			}));

		if (areas.length === 0 && lines.length === 0) {
			return [];
		}

		const shores = new Shores(areas, lines, Config.TileSize, this.mercatorScale);

		return [
			...lines.map(line => this.getLine(line, shores)),
			this.getShore(shores),
			...(this.flow ? [this.getRiver(shores)] : [])
		];
	}

	/**
	 * Rivers and canals without saw teeth (#1085). Still water (ponds, the sea) stays as mapped, and so does a corner that
	 * two pieces share or that lies where the tile was cut out of the map: there would be a gap
	 */
	private round(areas: Point[][][]): Point[][][] {
		if (!this.flow) {
			return areas;
		}

		const size = Config.TileSize;
		const uses = new Map<string, number>();
		const key = ([x, z]: Point): string => `${Math.round(x * 2)},${Math.round(z * 2)}`;

		for (const rings of areas) {
			for (const corner of new Set(rings.flatMap(ring => ring.map(key)))) {
				uses.set(corner, (uses.get(corner) ?? 0) + 1);
			}
		}

		return areas.map(rings => rings.map(ring => roundCorners(ring, true, this.mercatorScale, corner =>
			corner.some(v => v < 1 || v > size - 1) || uses.get(key(corner)) > 1 || !this.flow.getAt(...corner).some(v => v !== 0))));
	}

	private getLine({points, halfWidth}: WaterLine, shores: Shores): Tile3DProjectedGeometry {
		const builder = new Tile3DProjectedGeometryBuilder();
		builder.setZIndex(ZIndexMap.Waterway);
		builder.addRing(Tile3DRingType.Outer, points.map(([x, y]) => new Vec2(x, y)));
		builder.addPath({
			width: halfWidth * 2,
			uvFollowRoad: false,
			textureId: ProjectedTextures.Shore
		});

		const geometry = builder.getGeometry();

		for (const part of [geometry, geometry.far]) {
			if (!part) {
				continue;
			}

			const {positionBuffer, uvBuffer} = part;

			// The middle of a stream; a line drawn inside a river must not show on it
			for (let i = 0; i < uvBuffer.length / 2; i++) {
				const distance = shores.getDistance(positionBuffer[i * 3], positionBuffer[i * 3 + 2]);
				uvBuffer[i * 2 + 1] = 0;
				uvBuffer[i * 2] = Math.max(halfWidth, shores.minLineDepth, distance) / this.mercatorScale;
			}

			if (this.flow) {
				part.flowBuffer = this.flow.getBuffer(positionBuffer);
			}
		}

		return geometry;
	}

	private getRiver(shores: Shores): Tile3DProjectedGeometry {
		const {position, distance} = getRiverTriangles(shores, (x, z) => this.flow.getAt(x, z).some(v => v !== 0));

		return this.createSheet(ZIndexMap.River, {position, distance}, {position, distance}, () => 0);
	}

	private getShore(shores: Shores): Tile3DProjectedGeometry {
		const town = getTownMap(
			this.collection.areas
				.filter(({descriptor}) => descriptor.type === 'building')
				.flatMap(({rings}) => rings.map(({nodes}) => nodes.map(({x, y}): Point => [x, y])))
				.concat(getQuayEdges(this.collection.areas, this.mercatorScale)),
			Config.TileSize,
			this.mercatorScale
		);

		return this.createSheet(ZIndexMap.Shore, getShoreTriangles(shores), getShoreTriangles(shores, FarCoarser), town);
	}

	private createSheet(
		zIndex: number,
		sheet: Sheet,
		farSheet: Sheet,
		town: (x: number, z: number) => number
	): Tile3DProjectedGeometry {
		const cut = cutSheet(sheet);
		const boundingBox = new AABB3D();
		const point = new Vec3();

		for (let i = 0; i < cut.position.length; i += 3) {
			point.set(cut.position[i], 0, cut.position[i + 2]);
			boundingBox.includePoint(point);
		}

		return {
			type: 'projected',
			zIndex,
			boundingBox,
			...this.getSheetBuffers(cut, town),
			// whole triangles
			...(cut.distance.length !== farSheet.distance.length && {
				far: this.getSheetBuffers({...farSheet, share: farSheet.distance.map(() => 0)}, town)
			})
		};
	}

	private getSheetBuffers({position, distance, share}: ReturnType<typeof cutSheet>, town: (x: number, z: number) => number): FarGeometry {
		const count = distance.length;
		const normalBuffer = new Float32Array(count * 3);
		const uvBuffer = new Float32Array(count * 2);

		for (let i = 0; i < count; i++) {
			// x: the bank of a road that reaches into the water, see earthworksCutter
			normalBuffer[i * 3] = share[i];
			normalBuffer[i * 3 + 1] = 1;
			uvBuffer[i * 2] = distance[i] / this.mercatorScale;
			uvBuffer[i * 2 + 1] = town(position[i * 3], position[i * 3 + 2]);
		}

		return {
			positionBuffer: new Float32Array(position),
			normalBuffer,
			uvBuffer,
			textureIdBuffer: new Uint8Array(count).fill(ProjectedTextures.Shore),
			...(this.flow && {flowBuffer: this.flow.getBuffer(position)})
		};
	}
}

/** The triangles of water lie in the cells of the land already; where a road changes the land they are cut finer */
function cutSheet({position, distance}: Sheet): Sheet & {share: number[]} {
	const out: CutGeometry = {position: [], uv: [], share: []};

	for (let i = 0; i < distance.length; i += 3) {
		const corners = [0, 1, 2].map((k): Corner => [position[(i + k) * 3], position[(i + k) * 3 + 2], distance[i + k], 0]);
		const [cellX, cellZ] = [0, 1].map(axis => Math.floor((corners[0][axis] + corners[1][axis] + corners[2][axis]) / 3 / CellSize));

		if (isCellChanged(cellX, cellZ)) {
			cutInCell(corners, cellX, cellZ, true, out, true);
			continue;
		}

		for (const [x, z, u] of corners) {
			out.position.push(x, 0, z);
			out.uv.push(u, 0);
			out.share.push(0);
		}
	}

	return {position: out.position, distance: out.uv.filter((_, i) => i % 2 === 0), share: out.share};
}
