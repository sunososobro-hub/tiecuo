import Tile3DExtrudedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DExtrudedGeometry";
import AABB3D from "~/lib/math/AABB3D";
import MathUtils from "~/lib/math/MathUtils";
import OSMReference, {OSMReferenceType} from "~/lib/tile-processing/vector/features/OSMReference";
import {colorToComponents, getRotationVectorsFromOMBB} from "~/lib/tile-processing/tile3d/builders/utils";
import Tile3DMultipolygon from "~/lib/tile-processing/tile3d/builders/Tile3DMultipolygon";
import {Tile3DRingType} from "~/lib/tile-processing/tile3d/builders/Tile3DRing";
import FlatRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/FlatRoofBuilder";
import SkillionRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/SkillionRoofBuilder";
import RoofBuilder, {
	RoofGeometry,
	RoofParams,
	RoofSkirt
} from "~/lib/tile-processing/tile3d/builders/roofs/RoofBuilder";
import PyramidalRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/PyramidalRoofBuilder";
import HippedRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/HippedRoofBuilder";
import RoofGeometryValidator from "~/lib/tile-processing/tile3d/builders/roofs/RoofGeometryValidator";
import GabledRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/GabledRoofBuilder";
import MansardRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/MansardRoofBuilder";
import QuadrupleSaltboxRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/QuadrupleSaltboxRoofBuilder";
import WallsBuilder from "~/lib/tile-processing/tile3d/builders/WallsBuilder";
import OrientedGabledRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/OrientedGabledRoofBuilder";
import Vec3 from "~/lib/math/Vec3";
import OnionRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/OnionRoofBuilder";
import DomeRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/DomeRoofBuilder";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";
import SeededRandom from "~/lib/math/SeededRandom";
import Vec2 from "~/lib/math/Vec2";
import GambrelRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/GambrelRoofBuilder";
import OrientedGambrelRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/OrientedGambrelRoofBuilder";
import OrientedRoundRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/OrientedRoundRoofBuilder";
import OrientedSaltboxRoofBuilder from "~/lib/tile-processing/tile3d/builders/roofs/OrientedSaltboxRoofBuilder";
import Tile3DTerrainMaskGeometry from "~/lib/tile-processing/tile3d/features/Tile3DTerrainMaskGeometry";
import {appendArrayInPlace} from "~/lib/tile-processing/utils";

export enum RoofType {
	Flat,
	Gabled,
	Gambrel,
	Hipped,
	Pyramidal,
	Onion,
	Dome,
	Round,
	Skillion,
	Mansard,
	QuadrupleSaltbox,
	Saltbox
}

export default class Tile3DExtrudedGeometryBuilder {
	private readonly osmReference: OSMReference;
	private readonly arrays: {
		position: number[];
		uv: number[];
		normal: number[];
		textureId: number[];
		color: number[];
	} = {
		position: [],
		uv: [],
		normal: [],
		textureId: [],
		color: []
	};
	private readonly terrainMaskPositions: number[] = [];
	private readonly multipolygon: Tile3DMultipolygon;
	private readonly boundingBox: AABB3D = new AABB3D();

	/** @param smoothNormalsAngle see `Tile3DProviderParams` */
	public constructor(osmReference: OSMReference, multipolygon: Tile3DMultipolygon, private readonly smoothNormalsAngle?: number) {
		this.osmReference = osmReference;
		this.multipolygon = multipolygon;
	}

	public getAreaToOMBBRatio(): number {
		const ombb = this.multipolygon.getOMBB();
		const ombbArea = MathUtils.getPolygonAreaSigned(ombb);
		const multipolygonArea = this.multipolygon.getArea();

		return multipolygonArea / ombbArea;
	}

	public addWalls(
		{
			terrainHeight,
			minHeight,
			height,
			skirt,
			levels,
			windowWidth,
			color,
			textureIdWindow,
			textureIdWall,
			windowSeed,
			rings
		}: {
			terrainHeight: number;
			minHeight: number;
			height: number;
			skirt: RoofSkirt;
			levels: number;
			windowWidth: number;
			color: number;
			textureIdWindow: number;
			textureIdWall: number;
			windowSeed: number;
			/** Walls along these closed outlines instead of those of the building (the ground floor behind an arcade) */
			rings?: Vec2[][];
		}
	): void {
		const noWalls = minHeight >= height;

		if (skirt) {
			for (const {points, hasWindows} of skirt) {
				const vertices = points.map(point => point.position);
				const heights = points.map(point => point.height);

				let skirtPartMaxHeight = 0;

				for (const height of heights) {
					skirtPartMaxHeight = Math.max(skirtPartMaxHeight, height);
				}

				let levelHeight = (height - minHeight) / levels;

				if (levelHeight < 0.01 || levels === 0) {
					levelHeight = 4;
				}

				let skirtLevels = (skirtPartMaxHeight - height) / levelHeight;

				if (hasWindows && skirtLevels > 0.5) {
					skirtLevels = Math.round(skirtLevels);
				}

				const walls = WallsBuilder.build({
					vertices,
					minHeight: height,
					height: skirtPartMaxHeight,
					heightPoints: heights,
					levels: skirtLevels,
					windowWidth,
					textureIdWall,
					textureIdWindow: hasWindows ? textureIdWindow : textureIdWall,
					// starts on the roof: no grime of a wall's foot there (#503)
					uvOffset: new Vec2(0, 64),
					smoothNormalsAngle: this.smoothNormalsAngle
				});

				this.addAndPaintGeometry({
					position: walls.position,
					normal: walls.normal,
					uv: walls.uv,
					color,
					textureId: walls.textureId,
					heightOffset: terrainHeight
				});
			}
		}

		if (!noWalls) {
			const rng = new SeededRandom(windowSeed);

			for (const nodes of rings ?? this.multipolygon.rings.map(ring => ring.nodes)) {
				// Windows differ along the wall only: up it, uv counts floors from the foot, which the grime needs (#503)
				const uvOffset = new Vec2(Math.floor(rng.generate() * 256), 0);
				const walls = WallsBuilder.build({
					vertices: nodes.slice(),
					minHeight,
					height: height,
					levels,
					windowWidth,
					textureIdWall,
					textureIdWindow,
					uvOffset,
					smoothNormalsAngle: this.smoothNormalsAngle
				});

				this.addAndPaintGeometry({
					position: walls.position,
					normal: walls.normal,
					uv: walls.uv,
					color,
					textureId: walls.textureId,
					heightOffset: terrainHeight
				});
			}
		}

		if (minHeight > 0) {
			const roof = new FlatRoofBuilder().build({
				multipolygon: this.multipolygon,
				buildingHeight: minHeight,
				height: 0,
				minHeight: minHeight,
				flip: true,
				direction: 0,
				angle: 0,
				orientation: null,
				scaleX: 10,
				scaleY: 10,
				isStretched: false
			});

			this.addAndPaintGeometry({
				position: roof.position,
				normal: roof.normal,
				uv: roof.uv,
				color,
				textureId: ExtrudedTextures.RoofConcrete,
				heightOffset: terrainHeight
			});
		} else {
			const footprint = this.multipolygon.getFootprint({
				height: 0,
				flip: false
			});

			this.addMaskGeometry(footprint.positions);
		}
	}

	/**
	 * A Taiwanese temple ridge along the long side of the roof, both ends sweeping up and splitting in two.
	 * `height` is where the gable roof peaks, `unit` is one meter in horizontal units.
	 */
	public addSwallowtailRidge({height, unit, color}: {height: number; unit: number; color: number}): void {
		const {origin, rotVector0, rotVector1} = getRotationVectorsFromOMBB(this.multipolygon.getOMBB(), 'along', null);
		const start = Vec2.add(origin, Vec2.multiplyScalar(rotVector0, 0.5));
		const length = Vec2.getLength(rotVector1);
		const along = Vec2.multiplyScalar(rotVector1, 1 / length);
		const side = Vec2.multiplyScalar(Vec2.normalize(rotVector0), 0.18 * unit);
		const hits: number[] = [];

		// How far the roof reaches along the ridge line, the footprint can be any shape
		for (const ring of this.multipolygon.rings) {
			for (let i = 0; i < ring.nodes.length; i++) {
				const a = Vec2.sub(ring.nodes[i], start);
				const b = Vec2.sub(ring.nodes[(i + 1) % ring.nodes.length], start);
				const crossA = along.x * a.y - along.y * a.x;
				const crossB = along.x * b.y - along.y * b.x;

				if (crossA !== crossB && crossA * crossB <= 0) {
					const t = crossA / (crossA - crossB);

					// Not Vec2.dot, which clamps to -1..1
					hits.push((a.x + (b.x - a.x) * t) * along.x + (a.y + (b.y - a.y) * t) * along.y);
				}
			}
		}

		if (hits.length < 2) {
			return;
		}

		const from = Math.min(...hits);
		const half = (Math.max(...hits) - from) / 2;
		const position: number[] = [];
		const normal: number[] = [];
		const quad = (points: Vec3[]): void => {
			const n = Vec3.normalize(Vec3.cross(Vec3.sub(points[1], points[0]), Vec3.sub(points[3], points[0])));

			// Both windings, so it shows from either side
			for (const [order, sign] of [[[0, 1, 2, 0, 2, 3], 1], [[0, 2, 1, 0, 3, 2], -1]] as [number[], number][]) {
				for (const i of order) {
					position.push(points[i].x, points[i].y, points[i].z);
					normal.push(n.x * sign, n.y * sign, n.z * sign);
				}
			}
		};
		const point = (u: number, sideways: number, y: number): Vec3 => {
			const d = from + half * (1 + u);

			return new Vec3(start.x + along.x * d + side.x * sideways, y, start.y + along.y * d + side.y * sideways);
		};
		// u runs from -1 to 1 along the ridge and a bit beyond both ends
		const lift = (u: number): number => height + 1.3 * Math.pow(Math.abs(u), 4);
		const steps = 16;
		const reach = 1.12;

		for (let i = 0; i < steps; i++) {
			const u0 = -reach + 2 * reach * i / steps;
			const u1 = -reach + 2 * reach * (i + 1) / steps;
			// The outer ends thin out and fork
			const thickness = (u: number): number => 0.55 * Math.min(1, (reach - Math.abs(u)) * 4 + 0.2);
			const isTip = Math.max(Math.abs(u0), Math.abs(u1)) > 1;

			for (const fork of isTip ? [-1, 1] : [0]) {
				const spread = (u: number): number => fork * Math.max(0, Math.abs(u) - 1) * 14;
				const bottom0 = lift(u0);
				const bottom1 = lift(u1);

				for (const s of [-1, 1]) {
					quad([
						point(u0, spread(u0) + s, bottom0 - 0.1), point(u1, spread(u1) + s, bottom1 - 0.1),
						point(u1, spread(u1) + s, bottom1 + thickness(u1)), point(u0, spread(u0) + s, bottom0 + thickness(u0))
					]);
				}

				quad([
					point(u0, spread(u0) - 1, bottom0 + thickness(u0)), point(u1, spread(u1) - 1, bottom1 + thickness(u1)),
					point(u1, spread(u1) + 1, bottom1 + thickness(u1)), point(u0, spread(u0) + 1, bottom0 + thickness(u0))
				]);
			}
		}

		this.addAndPaintGeometry({
			position,
			normal,
			uv: new Array(position.length / 3 * 2).fill(0),
			color,
			textureId: ExtrudedTextures.RoofConcrete,
			heightOffset: 0
		});
	}

	/**
	 * A temple front on the longest wall, on the south side of the two if they are alike: a double door and a porch of stone columns under a beam.
	 * bottom is the foot of the wall, ground the lowest ground under the house, wallHeight up to the eaves
	 */
	public addTempleFront({bottom, ground, wallHeight, unit}: {
		bottom: number;
		ground: number;
		wallHeight: number;
		unit: number;
	}): void {
		let from: Vec2 = null;
		let along: Vec2 = null;
		let out: Vec2 = null;
		let length = 0;
		let best = 0;

		for (const ring of this.multipolygon.rings) {
			if (ring.type !== Tile3DRingType.Outer) {
				continue;
			}

			const nodes = ring.nodes;
			// Which way round the outline goes tells which side of a wall is outside
			const area = nodes.reduce((sum, a, i) => {
				const b = nodes[(i + 1) % nodes.length];

				return sum + a.x * b.y - b.x * a.y;
			}, 0);
			const turn = Math.sign(area);

			nodes.forEach((a, i) => {
				const edge = Vec2.sub(nodes[(i + 1) % nodes.length], a);
				const edgeLength = Vec2.getLength(edge);

				const direction = Vec2.multiplyScalar(edge, 1 / edgeLength);
				const outside = new Vec2(direction.y * turn, -direction.x * turn);
				// x points north
				const score = edgeLength * (1 - 0.25 * outside.x);

				if (score > best) {
					best = score;
					length = edgeLength;
					from = a;
					along = direction;
					out = outside;
				}
			});
		}

		// A wall too short for the door and a column on each side of it
		if (length < 5 * unit) {
			return;
		}

		const middle = length / 2;
		/** A box. u is meters from the middle of the wall, v meters out from it */
		const box = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, color: number): void => {
			const point = (u: number, v: number, y: number): Vec3 => {
				const d = middle + u * unit;

				return new Vec3(
					from.x + along.x * d + out.x * v * unit, y, from.y + along.y * d + out.y * v * unit
				);
			};
			const corners: [number, number][] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
			const quads = corners.map(([u, v], i) => {
				const [nextU, nextV] = corners[(i + 1) % 4];

				return [point(u, v, y0), point(nextU, nextV, y0), point(nextU, nextV, y1), point(u, v, y1)];
			});

			quads.push(corners.map(([u, v]) => point(u, v, y1)));
			this.addDoubleSidedQuads(quads, color);
		};
		const half = length / unit / 2;
		const top = bottom + wallHeight;
		const doorTop = bottom + wallHeight * 0.68;

		// The frame, then two leaves with a gap between them, each with a round knocker drawn as a small square
		box(-1.55, 1.55, 0, 0.06, bottom, doorTop + 0.25, 0x8E8A82);
		for (const side of [-1, 1]) {
			box(side * 0.03, side * 1.35, 0.06, 0.1, bottom, doorTop, 0x4A1612);
			box(side * 0.22, side * 0.42, 0.1, 0.13, bottom + wallHeight * 0.3, bottom + wallHeight * 0.35, 0xD9A62E);
		}

		const outer = Math.min(half - 0.3, 4.5);
		const columns = outer > 2.6 ? [-outer, -1.9, 1.9, outer] : [-outer, outer];

		for (const u of columns) {
			box(u - 0.28, u + 0.28, 0.62, 1.18, ground, bottom + 0.3, 0x77736C);
			box(u - 0.18, u + 0.18, 0.72, 1.08, bottom + 0.3, top, 0x9A958C);
		}

		box(-outer - 0.3, outer + 0.3, 0.68, 1.12, top - 0.4, top, 0x7E241C);
		// The porch floor
		box(-outer - 0.5, outer + 0.5, 0, 1.4, ground, bottom + 0.05, 0x8E8A82);
	}

	/** Open corridors along the longest wall, the south one of equal walls: floor slabs, parapets and columns */
	public addSchoolCorridors({bottom, ground, height, levels, unit}: {
		bottom: number;
		ground: number;
		height: number;
		levels: number;
		unit: number;
	}): void {
		let from: Vec2 = null;
		let along: Vec2 = null;
		let out: Vec2 = null;
		let length = 0;
		let best = 0;

		for (const ring of this.multipolygon.rings) {
			if (ring.type !== Tile3DRingType.Outer) {
				continue;
			}

			const nodes = ring.nodes;
			// Which way round the outline goes tells which side of a wall is outside
			const turn = Math.sign(nodes.reduce((sum, a, i) => {
				const b = nodes[(i + 1) % nodes.length];

				return sum + a.x * b.y - b.x * a.y;
			}, 0));

			nodes.forEach((a, i) => {
				const edge = Vec2.sub(nodes[(i + 1) % nodes.length], a);
				const edgeLength = Vec2.getLength(edge);
				const direction = Vec2.multiplyScalar(edge, 1 / edgeLength);
				const outside = new Vec2(direction.y * turn, -direction.x * turn);
				// x points north
				const score = edgeLength * (1 - 0.05 * outside.x);

				if (score > best) {
					best = score;
					length = edgeLength;
					from = a;
					along = direction;
					out = outside;
				}
			});
		}

		if (length < 8 * unit) {
			return;
		}

		const meters = length / unit;
		/** A box. u is meters along the wall, v meters out from it */
		const box = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, color: number): void => {
			const point = (u: number, v: number, y: number): Vec3 => new Vec3(
				from.x + (along.x * u + out.x * v) * unit, y, from.y + (along.y * u + out.y * v) * unit
			);
			const corners: [number, number][] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
			const quads = corners.map(([u, v], i) => {
				const [nextU, nextV] = corners[(i + 1) % 4];

				return [point(u, v, y0), point(nextU, nextV, y0), point(nextU, nextV, y1), point(u, v, y1)];
			});

			quads.push(corners.map(([u, v]) => point(u, v, y1)), corners.map(([u, v]) => point(u, v, y0)));
			this.addDoubleSidedQuads(quads, color);
		};
		const depth = 1.6;
		const levelHeight = height / levels;

		// Floor slabs from the second storey up to the roof of the top corridor, a railing wall on each floor
		for (let level = 1; level <= levels; level++) {
			const y = bottom + level * levelHeight;

			box(0, meters, 0, depth, y - 0.3 * unit, y, 0xF2F0EA);

			if (level < levels) {
				box(0, meters, depth - 0.15, depth, y, y + 1.1 * unit, 0x8F5A48);
			}
		}

		const bays = Math.max(1, Math.round(meters / 4.5));

		for (let i = 0; i <= bays; i++) {
			const u = Math.min(meters - 0.4, Math.max(0, i * meters / bays - 0.2));

			box(u, u + 0.4, depth - 0.3, depth + 0.1, ground, bottom + height, 0xF2F0EA);
		}
	}

	/** Four corners each, drawn with both windings so they show from either side */
	private addDoubleSidedQuads(quads: Vec3[][], color: number): void {
		const position: number[] = [];
		const normal: number[] = [];
		const uv: number[] = [];

		for (const points of quads) {
			const n = Vec3.normalize(Vec3.cross(Vec3.sub(points[1], points[0]), Vec3.sub(points[3], points[0])));

			// The lighting works out its directions from how uv changes over a face, so uv may not stand still
			const width = Vec3.getLength(Vec3.sub(points[1], points[0])) / 4;
			const height = Vec3.getLength(Vec3.sub(points[3], points[0])) / 4;
			const corners = [[0, 0], [width, 0], [width, height], [0, height]];

			for (const [order, sign] of [[[0, 1, 2, 0, 2, 3], 1], [[0, 2, 1, 0, 3, 2], -1]] as [number[], number][]) {
				for (const i of order) {
					position.push(points[i].x, points[i].y, points[i].z);
					normal.push(n.x * sign, n.y * sign, n.z * sign);
					uv.push(...corners[i]);
				}
			}
		}

		this.addAndPaintGeometry({
			position,
			normal,
			uv,
			color,
			textureId: ExtrudedTextures.FacadePlasterWall,
			heightOffset: 0
		});
	}

	public addRoof(params: {
		terrainHeight: number;
		type: RoofType;
		buildingHeight: number;
		minHeight: number;
		height: number;
		direction: number;
		angle: number;
		orientation: 'along' | 'across';
		color: number;
		textureId: number;
		scaleX: number;
		scaleY: number;
		isStretched: boolean;
		flip: boolean;
	}): {skirt?: RoofSkirt; facadeHeightOverride?: number} {
		let builder: RoofBuilder;

		switch (params.type) {
			case RoofType.Skillion: {
				builder = new SkillionRoofBuilder();
				break;
			}
			case RoofType.Pyramidal: {
				builder = new PyramidalRoofBuilder();
				break;
			}
			case RoofType.Onion: {
				builder = new OnionRoofBuilder();
				break;
			}
			case RoofType.Dome: {
				builder = new DomeRoofBuilder();
				break;
			}
			case RoofType.Hipped: {
				builder = new HippedRoofBuilder();
				break;
			}
			case RoofType.Gabled: {
				if (params.orientation === 'along' || params.orientation === 'across') {
					builder = new OrientedGabledRoofBuilder();
				} else {
					builder = new GabledRoofBuilder();
				}
				break;
			}
			case RoofType.Gambrel: {
				if (params.orientation === 'along' || params.orientation === 'across') {
					builder = new OrientedGambrelRoofBuilder();
				} else {
					builder = new GambrelRoofBuilder();
				}
				break;
			}
			case RoofType.Mansard: {
				builder = new MansardRoofBuilder();
				break;
			}
			case RoofType.Round:
				if (!params.orientation) {
					params.orientation = 'along';
				}

				builder = new OrientedRoundRoofBuilder();

				break;
			case RoofType.QuadrupleSaltbox: {
				builder = new QuadrupleSaltboxRoofBuilder();
				break;
			}
			case RoofType.Saltbox: {
				if (params.direction === null) {
					params.orientation = 'along';
				}

				builder = new OrientedSaltboxRoofBuilder();
				break;
			}
			default: {
				builder = new FlatRoofBuilder();
				break;
			}
		}

		const roof = this.buildRoofSafe(builder, {
			multipolygon: this.multipolygon,
			...params
		});
		this.addAndPaintGeometry({
			position: roof.position,
			normal: roof.normal,
			uv: roof.uv,
			color: params.color,
			textureId: params.textureId,
			heightOffset: params.terrainHeight
		});

		return {
			skirt: roof.addSkirt ? roof.skirt : null,
			facadeHeightOverride: roof.facadeHeightOverride
		};
	}

	private buildRoofSafe(builder: RoofBuilder, params: RoofParams): RoofGeometry {
		let roof = builder.build(params);

		if (roof === null/* || !RoofGeometryValidator.validate(roof, params.multipolygon)*/) {
			roof = new FlatRoofBuilder().build(params);
		}

		return roof;
	}

	/** A flat piece in front of a wall. Heights in the positions are absolute */
	public addPanel(
		{position, normal, uv, color, textureId}:
		{position: number[]; normal: number[]; uv: number[]; color: number; textureId: number}
	): void {
		const normals: number[] = [];

		for (let i = 0; i < position.length / 3; i++) {
			normals.push(...normal);
		}

		this.addAndPaintGeometry({position, normal: normals, uv, color, textureId, heightOffset: 0});
	}

	private addAndPaintGeometry(
		{
			position,
			normal,
			uv,
			color,
			textureId,
			heightOffset
		}: {
			position: number[];
			normal: number[];
			uv: number[];
			color: number;
			textureId: number | number[];
			heightOffset: number;
		}
	): void {
		this.applyHeightOffsetToVertices(position, heightOffset);
		this.addVerticesToBoundingBox(position);

		let shouldPushTextureId = true;

		appendArrayInPlace(this.arrays.position, position);
		appendArrayInPlace(this.arrays.normal, normal);
		appendArrayInPlace(this.arrays.uv, uv);

		if (typeof textureId !== 'number') {
			this.arrays.textureId.push(...textureId);
			shouldPushTextureId = false;
		}

		const vertexCount = position.length / 3;
		const colorComponents = colorToComponents(color);

		for (let i = 0; i < vertexCount; i++) {
			this.arrays.color.push(...colorComponents);

			if (shouldPushTextureId) {
				this.arrays.textureId.push(textureId as number);
			}
		}
	}

	private addMaskGeometry(position: number[]): void {
		for (let i = 0; i < position.length; i += 3) {
			this.terrainMaskPositions.push(position[i], position[i + 2]);
		}
	}

	private addVerticesToBoundingBox(vertices: number[]): void {
		const tempVec3 = new Vec3();

		for (let i = 0; i < vertices.length; i += 3) {
			tempVec3.set(vertices[i], vertices[i + 1], vertices[i + 2]);
			this.boundingBox.includePoint(tempVec3);
		}
	}

	private applyHeightOffsetToVertices(vertices: number[], heightOffset: number): void {
		for (let i = 1; i < vertices.length; i += 3) {
			vertices[i] += heightOffset;
		}
	}

	private getIDBuffer(): Uint32Array {
		const idBuffer = new Uint32Array(2);
		const osmType = this.osmReference.type;
		const osmId = this.osmReference.id;

		if (osmType === OSMReferenceType.Way || osmType === OSMReferenceType.Relation) {
			const typeInt = osmType === OSMReferenceType.Way ? 0 : 1;

			idBuffer[0] = Math.min(osmId, 0xffffffff);
			idBuffer[1] = MathUtils.shiftLeft(typeInt, 19) + MathUtils.shiftRight(typeInt, 32);
		}

		return idBuffer;
	}

	public getGeometry(): Tile3DExtrudedGeometry {
		return {
			type: 'extruded',
			boundingBox: this.boundingBox,
			positionBuffer: new Float32Array(this.arrays.position),
			normalBuffer: new Float32Array(this.arrays.normal),
			uvBuffer: new Float32Array(this.arrays.uv),
			textureIdBuffer: new Uint8Array(this.arrays.textureId),
			colorBuffer: new Uint8Array(this.arrays.color),
			idBuffer: this.getIDBuffer()
		};
	}

	public getTerrainMaskGeometry(): Tile3DTerrainMaskGeometry {
		return {
			type: 'mask',
			positionBuffer: new Float32Array(this.terrainMaskPositions)
		};
	}
}
