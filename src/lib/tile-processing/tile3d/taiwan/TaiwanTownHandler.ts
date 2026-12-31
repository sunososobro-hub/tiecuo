import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import Tile3DTerrainMaskGeometry from "~/lib/tile-processing/tile3d/features/Tile3DTerrainMaskGeometry";
import {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import Tile3DProjectedGeometryBuilder from "~/lib/tile-processing/tile3d/builders/Tile3DProjectedGeometryBuilder";
import {Tile3DRingType} from "~/lib/tile-processing/tile3d/builders/Tile3DRing";
import {PavementSize, ProjectedTextures, SlabSize} from "~/lib/tile-processing/tile3d/textures";
import {getGutters, getManholes, GutterWidth, ManholeSize} from "~/lib/tile-processing/tile3d/taiwan/gutters";
import {RoadShape} from "~/lib/tile-processing/tile3d/taiwan/roadShape";
import getTrafficLights, {hidesTrafficLight} from "~/lib/tile-processing/tile3d/taiwan/trafficLights";
import {getFlowerPots} from "~/lib/tile-processing/tile3d/taiwan/pots";
import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";
import RoadSpace from "~/lib/game/roadSpace";
import {getStreetTreeInstance, getStreetTrees} from "~/lib/tile-processing/tile3d/taiwan/streetTrees";
import getPaving, {Paving} from "~/lib/tile-processing/tile3d/taiwan/sidewalks";
import getForecourtRule from "~/lib/tile-processing/tile3d/taiwan/forecourts";
import getRedLines, {RedLineWidth} from "~/lib/tile-processing/tile3d/taiwan/redLines";
import {getOwnGround} from "~/lib/tile-processing/tile3d/groundMaterials";
import getRoadside, {RoadsideType} from "~/lib/tile-processing/tile3d/taiwan/roadside";
import {getWeeds} from "~/lib/tile-processing/tile3d/taiwan/weeds";
import Vec2 from "~/lib/math/Vec2";
import SeededRandom from "~/lib/math/SeededRandom";
import MathUtils from "~/lib/math/MathUtils";
import {ScooterColors} from "~/lib/tile-processing/tile3d/taiwan/scooterColors";
import {getBayPad} from "~/lib/tile-processing/tile3d/taiwan/bayPad";
import getHarbourScooters from "~/lib/tile-processing/tile3d/taiwan/harbourScooters";
import type {ShoreOnTile} from "~/lib/tile-processing/tile3d/coastSource";
import {HouseDepth, HouseRecipes, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {MappedLot} from "~/lib/tile-processing/tile3d/taiwan/mappedHouses";
import {isInsidePolygon, segmentTouchesBox} from "~/lib/tile-processing/tile3d/taiwan/geometry";
import {getParkedScooters} from "~/lib/tile-processing/tile3d/taiwan/streetRows";
import {ShopSignCount} from "~/lib/tile-processing/tile3d/taiwan/shopSigns";
import WireGroupBuilder from "~/lib/tile-processing/tile3d/builders/WireGroupBuilder";
import {NodeType} from "~/lib/tile-processing/powerline-graph/PowerlineNode";

// Built-up ground along town roads and, only when asked for, rows of made-up townhouses where the map has no buildings.
// The map has the real outlines of all of Taiwan now, so a gap in it is a real gap: nothing is made up. The rules are explained in docs/map-rules.md.
// All sizes are in meters

const TileSize = 611.4962158203125;

/** Roads that get houses, and the share of tall houses (three upper floors) along them */
const RoadClasses: Record<string, number> = {
	primary: 0.6, secondary: 0.5, tertiary: 0.35, unclassified: 0.1, residential: 0.15, living_street: 0.15
};
/** Road length around a place, in km per square km: nothing is built below the first, everything above the second */
const RuralDensity = 5;
const TownDensity = 11;
const DensityCells = 3;
/** Between the two above: a main road through land with this many roads has a sidewalk */
const UrbanDensity = 0.4;
/** Roads alone don't prove a town: made-up houses only stand this close to a building drawn on the map */
const EvidenceDistance = 40;

const Setback = 0.6;
const RoadClearance = 0.35;
const RailwayClearance = 4;
const CornerClearance = 5;
const RowLength: [number, number] = [4, 11];
const AlleyWidth: [number, number] = [2.2, 4.5];
const RepeatProbability = 0.35;
const MaxSlope = 3.5;
const RetryStep = 1.5;

/** Concrete around a house: up to the road, and a yard behind it */
const FrontSlab = 0.6;
const YardDepth: [number, number] = [1.2, 4.5];
/** Roads with a sidewalk or concrete along them, sidewalks.ts */
const PavedClasses = [...Object.keys(RoadClasses), 'trunk', 'service'];
/** Between a road and a house these stay what they are */
const OpenLand = ['water', 'grass', 'manicuredGrass', 'garden', 'farmland', 'forest', 'shrubbery', 'pitch', 'sand', 'rock'];
/** Utility poles along one side of town roads: their spacing, how far off the edge of the road, and from walls (arcades stay clear) */
const PoleSpacing = 30;
const PoleOffset = 0.45;
const PoleWallClearance = 1.2;
const PoleMappedClearance = 25;
/** Wires, only in the test area: between neighbors on the same road, not over a gap where a pole is missing */
const WireMaxSpan = PoleSpacing * 1.5;
/**
 * Scooters parked at the roadside: a place every so often, up to a few side by side, each square to the road in a
 * painted bay. Half their width and length, the size of a bay, and how near a building has to be
 */
const ScooterHalfWidth = 0.32;
const ScooterHalfLength = 0.87;
const BayWidth = 0.8;
const BayDepth = 2;
const BayLineWidth = 0.1;
/** From the edge of the road, the facade or a wall to the middle of the line of a bay */
const BayGap = 0.1;
/** How much a scooter stands crooked (radians) and off the middle of its bay: never over the lines */
const ScooterTurn = 0.05;
const ScooterShift = 0.04;
const ScooterSpot = 9;
const ScooterProbability = 0.6;
const ScooterGroup = 3;
const ScooterHouseReach = 5;
/** No two this close share a color */
const ScooterColorReach = 6;
/** The same for scooters side by side before the shops of a street, where many more stand */
const ScooterRowColorReach = 1.7;
/** Rows along a street: the share of houses with three upper floors, and of those with a shop */
const StreetTallShare = 0.7;
const SignProbability = 0.85;

interface Path {
	points: [number, number][];
	halfWidth: number;
	clearance: number;
	roadClass: string | null;
	id: number;
	oneway?: number;
	isFootway: boolean;
	/** For cars, of any class */
	isRoadway: boolean;
	pathClass?: string;
}

interface House {
	x: number;
	z: number;
	/** Direction the front faces */
	fx: number;
	fz: number;
	recipe: number;
	y: number;
	/** Stands where the map draws a house: kept on any slope */
	isMapped?: boolean;
	/** In a row along a street: the paved strip between the arcade and the road, and the sign, if there is a shop */
	strip?: number;
	sign?: number;
}

function getSegmentDistance(x: number, z: number, [ax, az]: [number, number], [bx, bz]: [number, number]): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

/** How far from the outline of a closed ring */
function getOutlineDistance(x: number, z: number, polygon: [number, number][]): number {
	return Math.min(...polygon.slice(1).map((b, i) => getSegmentDistance(x, z, polygon[i], b)));
}

export default class TaiwanTownHandler implements Handler {
	private mercatorScale: number = 1;
	private houses: House[] = null;
	private slabs: number[] = [];
	private poles: {x: number; z: number; rotation: number; y: number; type?: 'flowerPot' | 'tree' | 'shrubbery' | 'trafficLight' | RoadsideType; scale?: number}[] = [];

	private wires: [TaiwanTownHandler['poles'][number], TaiwanTownHandler['poles'][number]][] = [];

	private scooters: {x: number; z: number; rotation: number; y: number; color: number}[] = [];

	public constructor(
		private readonly collection: VectorFeatureCollection,
		private readonly tileX: number,
		private readonly tileY: number,
		private readonly makeUpHouses: boolean = false,
		private readonly mappedLots: MappedLot[] = [],
		/** Nothing stands on it */
		private readonly roadShape: RoadShape = null,
		private readonly getKerbLines: () => [number, number][][] = (): [number, number][][] => [],
		/** Water and harbours, for the scooters along them (harbourScooters.ts) */
		private readonly shore: ShoreOnTile = null
	) {
	}

	public setRoadGraph(): void {

	}

	public setMercatorScale(scale: number): void {
		this.mercatorScale = scale;
	}

	/** Drain covers and manholes, laid on the road and following the ground with it */
	private drains: {line: [number, number][]; width: number; repeat: number; textureId: number}[] = [];

	private createDrains(paths: Path[], isNearBuilding: (x: number, z: number) => boolean, size: number): TaiwanTownHandler['drains'] {
		const isWanted = (x: number, z: number): boolean => x >= 0 && z >= 0 && x <= size && z <= size &&
			isNearBuilding(x, z);
		// Not across the open mouth of a side street, where the edge of the road goes round the corner
		const isAtEdge = (x: number, z: number): boolean => isWanted(x, z) && !(this.roadShape?.getDepth(x, z) > GutterWidth * 1.5);

		return [
			...getGutters(paths, isAtEdge).map(line => ({line, width: GutterWidth, repeat: 1, textureId: ProjectedTextures.DrainGrate})),
			...getManholes(paths, isWanted).map(line => ({line, width: ManholeSize, repeat: ManholeSize, textureId: ProjectedTextures.Manhole}))
		];
	}

	private createDrain({line, width, repeat, textureId}: TaiwanTownHandler['drains'][number]): Tile3DFeature {
		const builder = new Tile3DProjectedGeometryBuilder();

		builder.setZIndex(ZIndexMap.Drain);
		builder.addRing(Tile3DRingType.Outer, line.map(([x, z]) => new Vec2(x * this.mercatorScale, z * this.mercatorScale)));
		builder.addPath({
			width: width * this.mercatorScale,
			uvFollowRoad: true,
			uvScaleY: repeat * this.mercatorScale,
			textureId
		});

		return builder.getGeometry();
	}

	private paving: Paving = {walks: [], yards: [], tiled: [], medians: []};
	/** Under the parked scooters, see bayPad.ts */
	private bayPads: [number, number][][] = [];

	/** Sidewalks and the concrete before the houses, see sidewalks.ts */
	private createPaving(): Tile3DFeature[] {
		const features: Tile3DFeature[] = [];
		const {mercatorScale: scale} = this;
		const toNodes = (points: [number, number][]): Vec2[] => points.map(([x, z]) => new Vec2(x * scale, z * scale));

		for (const [outlines, textureId, zIndex, uvScale] of <const>[
			[this.paving.yards, ProjectedTextures.Concrete, ZIndexMap.Construction, SlabSize * scale],
			// Lies where the concrete would, under whatever the map draws itself
			[this.paving.tiled, ProjectedTextures.Pavement, ZIndexMap.Construction, PavementSize * scale],
			[this.paving.walks, ProjectedTextures.Pavement, ZIndexMap.FootwayArea, PavementSize * scale],
			// In the layers of the roads: asphalt among the concrete would be one more draw of the ground
			[this.bayPads, ProjectedTextures.Asphalt, ZIndexMap.AsphaltArea, 20]
		]) {
			for (const outline of outlines) {
				const builder = new Tile3DProjectedGeometryBuilder();

				builder.setZIndex(zIndex);
				builder.addRing(Tile3DRingType.Outer, toNodes(outline));
				// The bricks lie along the road
				builder.addPolygon({height: 0, textureId, uvScale, addUsageMask: true, isOriented: textureId === ProjectedTextures.Pavement});
				features.push(builder.getGeometry(), builder.getTerrainMaskGeometry());
			}
		}

		return features;
	}

	/** Where the kerb has paving behind it: generated, or a footway or paved area of the map (redLines.ts) */
	private createRedLines(): Tile3DFeature[] {
		const {mercatorScale: scale} = this;
		const toPoints = (nodes: {x: number; y: number}[]): [number, number][] => nodes.map(n => [n.x / scale, n.y / scale]);
		const paved = new Grid<[number, number][]>();
		const footways = new Grid<{a: [number, number]; b: [number, number]; half: number}>();

		for (const polygon of [
			...this.paving.walks, ...this.paving.yards, ...this.paving.tiled,
			...this.collection.areas.filter(({descriptor}) => descriptor.type === 'pavement')
				.flatMap(({rings}) => rings.map(({nodes}) => toPoints(nodes)))
		]) {
			const xs = polygon.map(p => p[0]);
			const zs = polygon.map(p => p[1]);

			paved.add(polygon, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
		}

		for (const {descriptor, nodes} of this.collection.polylines) {
			if (descriptor.type === 'path' && descriptor.pathType === 'footway') {
				const half = (descriptor.width || 2) / 2;
				const points = toPoints(nodes);

				points.slice(1).forEach((b, i) => footways.addAround({a: points[i], b, half}, [points[i], b], half));
			}
		}

		const isPaved = (x: number, z: number): boolean =>
			Array.from(paved.find(x, z, x, z)).some(polygon => isInsidePolygon(x, z, polygon)) ||
			Array.from(footways.find(x, z, x, z)).some(({a, b, half}) => {
				const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
				const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));

				return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < half;
			});

		return getRedLines(this.getKerbLines(), isPaved).map(line => {
			const builder = new Tile3DProjectedGeometryBuilder();

			builder.setZIndex(ZIndexMap.RoadPaint);
			builder.addRing(Tile3DRingType.Outer, line.map(([x, z]) => new Vec2(x * scale, z * scale)));
			builder.addPath({width: RedLineWidth * scale, uvFollowRoad: true, textureId: ProjectedTextures.RedPaint});

			return builder.getGeometry();
		}).filter(({positionBuffer}) => positionBuffer.length > 0);
	}

	/** Which forecourts get paving stones instead of concrete (#465), see forecourts.ts */
	private getForecourtRule(paths: Path[]): ReturnType<typeof getForecourtRule> {
		const {mercatorScale: scale} = this;
		const toPoints = (nodes: {x: number; y: number}[]): [number, number][] => nodes.map(n => [n.x / scale, n.y / scale]);
		// In the same order as the outlines given to `getPaving`
		const buildings = this.collection.areas
			.filter(({descriptor}) => descriptor.type === 'building')
			.flatMap(({rings, descriptor, osmReference}) => {
				const ground = getOwnGround(osmReference ?? null, scale)?.textureId;
				const own = ground === ProjectedTextures.Pavement ? <const>'paving_stones' :
					ground === ProjectedTextures.Concrete ? <const>'concrete' : undefined;

				return rings.map(({nodes}) => ({outline: toPoints(nodes), kind: descriptor.buildingKind, own}));
			});
		// The sidewalk a road is tagged with runs over the same points as the road: not a path of its own
		const getKey = ({points}: Path): string => [points[0], points[points.length - 1]].flat().map(Math.round).join();
		const roads = new Set(paths.filter(path => path.isRoadway).map(getKey));

		return getForecourtRule(
			buildings,
			paths.filter(path => path.isFootway && path.pathClass !== 'cycleway' && !roads.has(getKey(path))).map(path => path.points),
			this.collection.areas.filter(({descriptor}) => descriptor.type === 'pavement')
				.flatMap(({rings}) => rings.map(({nodes}) => toPoints(nodes)))
		);
	}

	public getRequestedHeightPositions(): RequestedHeightParams {
		this.houses = this.createHouses().concat(this.createMappedHouses());
		this.parkBeforeShops();
		this.parkAtHarbour();

		if (this.houses.length === 0 && this.poles.length === 0 && this.scooters.length === 0) {
			return null;
		}

		const positions: number[] = [];

		for (const house of this.houses) {
			for (const [x, z] of [[-1, 0], [1, 0], [1, -HouseDepth], [-1, -HouseDepth]]) {
				positions.push(...this.toWorld(house, x * HouseWidth / 2, z).map(v => v * this.mercatorScale));
			}
		}

		const houseCount = this.houses.length;

		for (const {x, z} of this.poles) {
			positions.push(x * this.mercatorScale, z * this.mercatorScale);
		}

		const firstScooter = houseCount * 4 + this.poles.length;

		for (const {x, z} of this.scooters) {
			positions.push(x * this.mercatorScale, z * this.mercatorScale);
		}

		return {
			positions: new Float64Array(positions),
			callback: (heights: Float64Array): void => {
				this.poles.forEach((pole, i) => pole.y = heights[houseCount * 4 + i]);
				this.scooters.forEach((scooter, i) => scooter.y = heights[firstScooter + i]);
				this.houses = this.houses.filter((house, i) => {
					const corners = Array.from(heights.slice(i * 4, i * 4 + 4));
					house.y = Math.max(...corners);

					return house.isMapped || house.y - Math.min(...corners) < MaxSlope;
				});
			}
		};
	}

	public getFeatures(): Tile3DFeature[] {
		const features: Tile3DFeature[] = this.houses.map(house => this.createSlab(house));

		features.push(...this.createPaving(), ...this.createRedLines());
		features.push(...this.drains.map(drain => this.createDrain(drain)));

		// The ground turns to concrete, soil and gravel around these, as around the drawn buildings (terrain.frag)
		if (this.slabs.length > 0) {
			features.push(<Tile3DTerrainMaskGeometry>{
				type: 'mask',
				positionBuffer: new Float32Array(this.slabs)
			});
		}

		features.push(...this.houses.map(house => (<Tile3DInstance>{
			type: 'instance',
			instanceType: `house${house.recipe}`,
			x: house.x * this.mercatorScale,
			y: house.y * this.mercatorScale,
			z: house.z * this.mercatorScale,
			scale: this.mercatorScale,
			rotation: Math.atan2(house.fx, house.fz)
		})));

		features.push(...this.houses.filter(house => house.sign !== undefined).map(house => (<Tile3DInstance>{
			type: 'instance',
			instanceType: `shopSign${house.sign}`,
			x: house.x * this.mercatorScale,
			y: house.y * this.mercatorScale,
			z: house.z * this.mercatorScale,
			scale: this.mercatorScale,
			rotation: Math.atan2(house.fx, house.fz)
		})));

		features.push(...this.poles.map(pole => pole.type === 'tree' ? getStreetTreeInstance(pole, this.mercatorScale) : (<Tile3DInstance>{
			type: 'instance',
			instanceType: pole.type ?? 'utilityPole',
			x: pole.x * this.mercatorScale,
			y: pole.y * this.mercatorScale,
			z: pole.z * this.mercatorScale,
			scale: (pole.scale ?? 1) * this.mercatorScale,
			rotation: pole.rotation
		})));

		for (const ends of this.wires) {
			const [start, end] = ends.map(pole => ({
				position: new Vec2(pole.x * this.mercatorScale, pole.z * this.mercatorScale),
				type: NodeType.Pole,
				rotation: pole.rotation
			}));

			features.push(...new WireGroupBuilder().build(
				{start, end}, ends[0].y * this.mercatorScale, ends[1].y * this.mercatorScale, this.mercatorScale
			));
		}

		features.push(...this.scooters.map(scooter => (<Tile3DInstance>{
			type: 'instance',
			instanceType: `scooter${scooter.color}`,
			x: scooter.x * this.mercatorScale,
			y: scooter.y * this.mercatorScale,
			z: scooter.z * this.mercatorScale,
			scale: this.mercatorScale,
			rotation: scooter.rotation
		})));

		return features;
	}

	private createMappedHouses(): House[] {
		const lastSigns: number[] = [];

		return this.mappedLots.map(({id, x, z, fx, fz, strip}) => {
			const rnd = new SeededRandom(id);
			const house: House = {
				x, z, fx, fz, y: 0, isMapped: true, strip,
				recipe: this.pickRecipe(rnd, strip === undefined ? RoadClasses.residential : StreetTallShare)
			};

			if (strip !== undefined && rnd.generate() < SignProbability) {
				// No two of the same shop near each other
				const free = Array.from({length: ShopSignCount}, (_, i) => i).filter(i => !lastSigns.includes(i));
				house.sign = free[Math.floor(rnd.generate() * free.length)];
				lastSigns.push(house.sign);

				if (lastSigns.length > ShopSignCount / 2) {
					lastSigns.shift();
				}
			}

			return house;
		});
	}

	/** Scooters side by side in front of the arcades, across the strip, their back to the road */
	private parkBeforeShops(): void {
		for (const house of this.houses) {
			if (house.strip === undefined) {
				continue;
			}

			let lastOffset = -Infinity;

			for (const {offset, turn} of getParkedScooters(Math.floor(Math.abs(house.x * 131 + house.z * 17)))) {
				const middle = BayGap + BayDepth / 2;
				const ends = [middle - ScooterHalfLength, middle, middle + ScooterHalfLength].map(d => this.toWorld(house, offset, d));
				const [x, z] = ends[1];

				if (this.poles.some(pole => ends.some(([ex, ez]) => Math.hypot(pole.x - ex, pole.z - ez) < ScooterHalfWidth + 0.4))) {
					continue;
				}

				const near = this.scooters.filter(other => Math.hypot(other.x - x, other.z - z) < ScooterRowColorReach).map(o => o.color);
				const free = ScooterColors.map((_, c) => c).filter(c => !near.includes(c));
				const pick = Math.floor(Math.abs(x * 7 + z * 13));

				this.paintBay(
					(across, along) => this.toWorld(house, offset + across, middle + along),
					offset - lastOffset < BayWidth + 0.01
				);
				lastOffset = offset;
				this.scooters.push({
					x, z, y: 0,
					rotation: Math.atan2(-house.fx, -house.fz) + turn,
					color: free.length > 0 ? free[pick % free.length] : pick % ScooterColors.length
				});
			}
		}
	}

	/** Rows of scooters along the streets of a harbour (#905) */
	private parkAtHarbour(): void {
		if (!this.shore || this.shore.basins.length + this.shore.ports.length === 0) {
			return;
		}

		const {mercatorScale: scale} = this;
		const toPoints = (points: {x: number; y: number}[]): [number, number][] => points.map(n => [n.x / scale, n.y / scale]);
		const toOutlines = (outlines: ShoreOnTile['water']): [number, number][][] => outlines.flat()
			.map(({points}) => points.map(([x, z]): [number, number] => [x / scale, z / scale]));
		const rows = getHarbourScooters({
			roads: this.collection.polylines
				.filter(({descriptor}) => descriptor.type === 'path' && descriptor.pathType === 'roadway')
				.map(({descriptor, nodes}) => (
					{points: toPoints(nodes), halfWidth: (descriptor.width || 6) / 2, roadClass: descriptor.roadClass}
				)),
			harbours: toOutlines([...this.shore.basins, ...this.shore.ports]),
			water: toOutlines(this.shore.water),
			walls: this.collection.areas.filter(({descriptor}) => descriptor.type === 'building')
				.flatMap(({rings}) => rings.map(({nodes}) => toPoints(nodes))),
			taken: [...this.scooters, ...this.poles],
			size: TileSize / scale
		});

		for (const {x, z, rotation, across: [ax, az], along: [dx, dz], isShared} of rows) {
			const pick = Math.floor(Math.abs(x * 7 + z * 13));
			const near = this.scooters.filter(other => Math.hypot(other.x - x, other.z - z) < ScooterRowColorReach).map(o => o.color);
			const free = ScooterColors.map((_, c) => c).filter(c => !near.includes(c));

			this.paintBay((across, along) => [x + ax * across + dx * along, z + az * across + dz * along], isShared);
			this.scooters.push({x, z, y: 0, rotation, color: free.length > 0 ? free[pick % free.length] : pick % ScooterColors.length});
		}
	}

	/**
	 * The white lines around one scooter. `at` gives the place `across` to the side of the middle of the bay and `along`
	 * its depth. A bay next to the one painted before leaves out the line they share
	 */
	private paintBay(at: (across: number, along: number) => number[], isShared: boolean): void {
		const [w, d] = [BayWidth / 2, BayDepth / 2];
		const lines: [number, number, number, number][] = [[-w, -d, w, -d], [-w, d, w, d], [w, -d, w, d]];

		if (!isShared) {
			lines.push([-w, -d, -w, d]);
		}

		this.bayPads.push(getBayPad(at, BayWidth, BayDepth, BayGap));

		for (const [a, b, c, e] of lines) {
			this.drains.push({
				line: <[number, number][]>[at(a, b), at(c, e)],
				width: BayLineWidth, repeat: 1, textureId: ProjectedTextures.RoadPaint
			});
		}
	}

	/** Poles beside roads where buildings are, never on any road or path, in water or against a wall */
	private createPoles(paths: Path[], isNearBuilding: (x: number, z: number) => boolean, size: number): TaiwanTownHandler['poles'] {
		const roadSpace = new RoadSpace(paths);
		const blocked = new Grid<[number, number][]>();
		const poleGrid = new Grid<[number, number, number]>();
		const poles: TaiwanTownHandler['poles'] = [];
		const maxWidths = new Map<string, number>();
		const getKey = ({points}: Path): string => [points[0], points[points.length - 1]].flat().map(Math.round).join();
		const addPole = (x: number, z: number, radius: number): void => poleGrid.add([x, z, radius], x, z, x, z);

		for (const path of paths) {
			maxWidths.set(getKey(path), Math.max(maxWidths.get(getKey(path)) ?? 0, path.halfWidth));
		}

		for (const {descriptor, rings} of this.collection.areas) {
			if (!['building', 'buildingPart', 'water'].includes(descriptor.type)) {
				continue;
			}

			for (const {nodes} of rings) {
				const polygon = nodes.map(node => <[number, number]>[node.x / this.mercatorScale, node.y / this.mercatorScale]);
				const xs = polygon.map(p => p[0]);
				const zs = polygon.map(p => p[1]);
				const d = PoleWallClearance;

				blocked.add(polygon, Math.min(...xs) - d, Math.min(...zs) - d, Math.max(...xs) + d, Math.max(...zs) + d);
			}
		}

		// Poles that are on the map are drawn already
		for (const {descriptor, x, y} of this.collection.nodes) {
			if (descriptor.type === 'utilityPole') {
				addPole(x / this.mercatorScale, y / this.mercatorScale, PoleMappedClearance);
			}
		}

		const fits = (x: number, z: number): boolean => {
			if (x < 0 || z < 0 || x >= size || z >= size || !isNearBuilding(x, z)) {
				return false;
			}

			for (const [px, pz, radius] of poleGrid.find(x - PoleMappedClearance, z - PoleMappedClearance, x + PoleMappedClearance, z + PoleMappedClearance)) {
				if (Math.hypot(px - x, pz - z) < radius) {
					return false;
				}
			}

			if (roadSpace.gap(x, z) < RoadClearance) {
				return false;
			}

			for (const polygon of blocked.find(x, z, x, z)) {
				if (isInsidePolygon(x, z, polygon) ||
					polygon.some((a, i) => i > 0 && getSegmentDistance(x, z, polygon[i - 1], a) < PoleWallClearance)) {
					return false;
				}
			}

			return true;
		};

		const roads = paths.filter(path => path.roadClass !== null)
			.sort((a, b) => b.halfWidth - a.halfWidth || a.id - b.id);

		for (const road of roads) {
			const offset = (maxWidths.get(getKey(road)) ?? road.halfWidth) + PoleOffset;
			const side = road.id % 2 === 0 ? 1 : -1;
			// Distance along the road to the next pole, carried over its bends
			let position = CornerClearance;
			let previous: TaiwanTownHandler['poles'][number] = null;

			for (let i = 0; i < road.points.length - 1; i++) {
				const [ax, az] = road.points[i];
				const [bx, bz] = road.points[i + 1];
				const length = Math.hypot(bx - ax, bz - az);
				const dx = (bx - ax) / length;
				const dz = (bz - az) / length;

				for (; position < length; position += PoleSpacing) {
					const x = ax + dx * position - dz * side * offset;
					const z = az + dz * position + dx * side * offset;

					if (fits(x, z)) {
						const pole = {x, z, rotation: Math.atan2(dx, dz), y: 0};

						if (previous && this.canStringWire(previous, pole, blocked)) {
							this.wires.push([previous, pole]);
						}

						poles.push(pole);
						previous = pole;
						addPole(x, z, PoleSpacing / 2);
					}
				}

				position -= length;
			}
		}

		return poles;
	}

	/** Utility poles stand along the outer sides of a divided road, never in its middle */
	private clearMedians(): void {
		const medians = new Grid<[number, number]>();
		const reach = PoleOffset + 2;

		this.paving.medians.forEach(([x, z]) => medians.add([x, z], x, z, x, z));

		const isClear = ({x, z, type}: TaiwanTownHandler['poles'][number]): boolean => type !== undefined ||
			!Array.from(medians.find(x - reach, z - reach, x + reach, z + reach)).some(([mx, mz]) => Math.hypot(mx - x, mz - z) < reach);

		this.poles = this.poles.filter(isClear);
		this.wires = this.wires.filter(ends => ends.every(isClear));
	}

	/** Close enough, and not through a building */
	private canStringWire(
		a: {x: number; z: number}, b: {x: number; z: number}, blocked: Grid<[number, number][]>
	): boolean {
		const length = Math.hypot(b.x - a.x, b.z - a.z);

		if (length > WireMaxSpan) {
			return false;
		}

		for (let i = 1; i < length; i++) {
			const x = a.x + (b.x - a.x) * i / length;
			const z = a.z + (b.z - a.z) * i / length;

			if (Array.from(blocked.find(x, z, x, z)).some(polygon => isInsidePolygon(x, z, polygon))) {
				return false;
			}
		}

		return true;
	}

	/** Scooters along the road in front of buildings: never on any road or path, in water, in an arcade or in a pole */
	private createScooters(paths: Path[]): TaiwanTownHandler['scooters'] {
		const roadSpace = new RoadSpace(paths);
		const walls = new Grid<{polygon: [number, number][]; isHouse: boolean}>();
		const scooters: TaiwanTownHandler['scooters'] = [];
		const parked = new Grid<TaiwanTownHandler['scooters'][number]>();
		const standing = new Grid<{x: number; z: number}>();
		this.poles.forEach(pole => standing.add(pole, pole.x, pole.z, pole.x, pole.z));
		const maxWidths = new Map<string, number>();
		const getKey = ({points}: Path): string => [points[0], points[points.length - 1]].flat().map(Math.round).join();
		const size = TileSize / this.mercatorScale;

		for (const path of paths) {
			maxWidths.set(getKey(path), Math.max(maxWidths.get(getKey(path)) ?? 0, path.halfWidth));
		}

		for (const {descriptor, rings} of this.collection.areas) {
			if (!['building', 'buildingPart', 'water'].includes(descriptor.type)) {
				continue;
			}

			for (const {nodes} of rings) {
				const polygon = nodes.map(node => <[number, number]>[node.x / this.mercatorScale, node.y / this.mercatorScale]);
				const xs = polygon.map(p => p[0]);
				const zs = polygon.map(p => p[1]);
				const d = ScooterHouseReach;

				walls.add(
					{polygon, isHouse: descriptor.type !== 'water'},
					Math.min(...xs) - d, Math.min(...zs) - d, Math.max(...xs) + d, Math.max(...zs) + d
				);
			}
		}

		const isFree = (x: number, z: number): boolean => {
			if (x < 0 || z < 0 || x >= size || z >= size) {
				return false;
			}

			if (roadSpace.gap(x, z) < BayGap / 2) {
				return false;
			}

			for (const {polygon} of walls.find(x, z, x, z)) {
				if (isInsidePolygon(x, z, polygon) || getOutlineDistance(x, z, polygon) < BayGap / 2) {
					return false;
				}
			}

			const gap = ScooterHalfWidth + 0.4;

			return !Array.from(standing.find(x - gap, z - gap, x + gap, z + gap))
				.some(pole => Math.hypot(pole.x - x, pole.z - z) < gap);
		};
		const isByHouse = (x: number, z: number): boolean => Array.from(walls.find(x, z, x, z))
			.some(({polygon, isHouse}) => isHouse && getOutlineDistance(x, z, polygon) < ScooterHouseReach);

		const roads = paths.filter(path => path.roadClass !== null)
			.sort((a, b) => b.halfWidth - a.halfWidth || a.id - b.id);

		for (const road of roads) {
			const offset = (maxWidths.get(getKey(road)) ?? road.halfWidth) + BayGap + BayDepth / 2;
			const rnd = new SeededRandom(Math.floor((road.id % 1e6) * 13 + road.points[0][0] * 3 + road.points[0][1] * 7));

			for (let i = 0; i < road.points.length - 1; i++) {
				const [ax, az] = road.points[i];
				const [bx, bz] = road.points[i + 1];
				const length = Math.hypot(bx - ax, bz - az);
				const dx = (bx - ax) / length;
				const dz = (bz - az) / length;

				for (let spot = CornerClearance; spot < length - CornerClearance; spot += ScooterSpot) {
					for (const side of [1, -1]) {
						if (rnd.generate() > ScooterProbability) {
							continue;
						}

						const count = 1 + Math.floor(rnd.generate() * ScooterGroup);

						// The bay before this one along the road, to share its line
						let last = -Infinity;

						for (let k = 0; k < count; k++) {
							const position = spot + k * BayWidth;
							const x = ax + dx * position - dz * side * offset;
							const z = az + dz * position + dx * side * offset;
							const [nx, nz] = [-dz * side, dx * side];
							const at = (across: number, along: number): number[] => [x + dx * across + nx * along, z + dz * across + nz * along];
							const outline = [-1, 0, 1].flatMap(s => [-1, 0, 1].map(t => at(s * BayWidth / 2, t * BayDepth / 2)));
							const isTaken = Array.from(parked.find(x - BayDepth, z - BayDepth, x + BayDepth, z + BayDepth))
								.some(other => Math.hypot(other.x - x, other.z - z) < BayWidth - 0.01);

							if (position > length - CornerClearance || isTaken || !isByHouse(x, z) || !outline.every(([ex, ez]) => isFree(ex, ez))) {
								continue;
							}

							const reach = ScooterColorReach;
							const taken = new Set(Array.from(parked.find(x - reach, z - reach, x + reach, z + reach))
								.filter(other => Math.hypot(other.x - x, other.z - z) < ScooterColorReach)
								.map(other => other.color));
							const free = ScooterColors.map((_, c) => c).filter(c => !taken.has(c));

							if (free.length === 0) {
								continue;
							}

							this.paintBay(at, position - last < BayWidth + 0.01);
							last = position;

							// Nose away from the road, never quite straight
							const [sx, sz] = at((rnd.generate() - 0.5) * 2 * ScooterShift, (rnd.generate() - 0.5) * 2 * ScooterShift);

							scooters.push({
								x: sx, z: sz, y: 0,
								rotation: Math.atan2(nx, nz) + (rnd.generate() - 0.5) * 2 * ScooterTurn,
								color: free[Math.floor(rnd.generate() * free.length)]
							});
							parked.add(scooters[scooters.length - 1], sx, sz, sx, sz);
						}
					}
				}
			}
		}

		return scooters;
	}

	private createSlab(house: House): Tile3DFeature {
		const rnd = new SeededRandom(Math.floor(house.x * 131 + house.z * 17));
		const back = -HouseDepth - YardDepth[0] - rnd.generate() * (YardDepth[1] - YardDepth[0]);
		const half = HouseWidth / 2;
		const front = house.strip ?? FrontSlab;
		const builder = new Tile3DProjectedGeometryBuilder();

		const corners = [
			[-half, front], [half, front], [half, back], [-half, back], [-half, front]
		].map(([x, z]) => {
			const [worldX, worldZ] = this.toWorld(house, x, z);

			return new Vec2(worldX * this.mercatorScale, worldZ * this.mercatorScale);
		});

		builder.addRing(Tile3DRingType.Outer, corners);
		this.slabs.push(...[0, 1, 2, 0, 2, 3].flatMap(i => [corners[i].x, corners[i].y]));
		builder.setZIndex(ZIndexMap.Construction);
		builder.addPolygon({
			height: 0,
			textureId: ProjectedTextures.Concrete,
			uvScale: SlabSize * this.mercatorScale
		});

		return builder.getGeometry();
	}

	private toWorld({x, z, fx, fz}: House, localX: number, localZ: number): [number, number] {
		return [x + fz * localX + fx * localZ, z - fx * localX + fz * localZ];
	}

	private toLocal({x, z, fx, fz}: House, worldX: number, worldZ: number): [number, number] {
		return [(worldX - x) * fz - (worldZ - z) * fx, (worldX - x) * fx + (worldZ - z) * fz];
	}

	private getPaths(): Path[] {
		const paths: Path[] = [];

		for (const {descriptor, nodes, osmReference} of this.collection.polylines) {
			if ((descriptor.type !== 'path' && descriptor.type !== 'waterway') || nodes.length < 2) {
				continue;
			}

			const isRailway = descriptor.pathType === 'railway';
			const isRoad = descriptor.pathType === 'roadway' && descriptor.roadClass in RoadClasses;

			paths.push({
				points: nodes.map(node => [node.x / this.mercatorScale, node.y / this.mercatorScale]),
				halfWidth: (descriptor.width || 2) / 2,
				clearance: isRailway ? RailwayClearance : RoadClearance,
				roadClass: isRoad ? descriptor.roadClass : null,
				id: osmReference?.id || 0,
				isFootway: descriptor.pathType === 'footway' || descriptor.pathType === 'cycleway',
				isRoadway: descriptor.pathType === 'roadway',
				pathClass: descriptor.roadClass,
				oneway: descriptor.pathType !== 'roadway' ? 0 : descriptor.lanesBackward === 0 ? 1 : descriptor.lanesForward === 0 ? -1 : 0
			});
		}

		return paths;
	}

	private createHouses(): House[] {
		const size = TileSize / this.mercatorScale;
		const paths = this.getPaths();
		const roads = paths.filter(path => path.roadClass !== null);
		const roadDensity = this.getDensityMap(roads, size);
		const isNearBuilding = this.getBuildingTest();
		const density = (x: number, z: number): number => isNearBuilding(x, z) ? roadDensity(x, z) : 0;

		this.drains = this.createDrains(paths, isNearBuilding, size);

		if (!this.makeUpHouses) {
			// Made-up houses front right on the road and leave no room for poles
			this.poles = this.createPoles(paths, isNearBuilding, size);
			const outlines = this.collection.areas
				.filter(({descriptor}) => descriptor.type === 'building')
				.flatMap(({rings}) => rings.map(({nodes}) => nodes.map(node => <[number, number]>[
					node.x / this.mercatorScale, node.y / this.mercatorScale
				])));
			this.poles.push(...getFlowerPots(outlines, paths, size).map(pot => ({...pot, y: 0, type: <const>'flowerPot'})));
			const blocked = this.collection.areas
				.filter(({descriptor}) => ['building', 'buildingPart', 'water'].includes(descriptor.type))
				.flatMap(({rings}) => rings.map(({nodes}) => nodes.map(node => <[number, number]>[
					node.x / this.mercatorScale, node.y / this.mercatorScale
				])));
			this.paving = getPaving(
				paths.map(path => ({...path, roadClass: path.isRoadway && PavedClasses.includes(path.pathClass) ? path.pathClass : null})), outlines,
				this.collection.areas.filter(({descriptor}) => OpenLand.includes(descriptor.type))
					.flatMap(({rings}) => rings.map(({nodes}) => nodes.map(node => <[number, number]>[
						node.x / this.mercatorScale, node.y / this.mercatorScale
					]))),
				size,
				(x, z) => isNearBuilding(x, z) && roadDensity(x, z) > UrbanDensity,
				this.getForecourtRule(paths)
			);
			this.clearMedians();
			// Before the trees and scooters: those make room for them
			const signals = this.collection.nodes.filter(({descriptor}) => descriptor.type === 'trafficSignals')
				.map(({x, y}) => <[number, number]>[x / this.mercatorScale, y / this.mercatorScale]);
			const standing = this.poles.slice();
			const lights = getTrafficLights(signals, paths, (x, z) =>
				standing.some(pole => Math.hypot(pole.x - x, pole.z - z) < 1.5) ||
				// Behind the kerb, which goes round the corner
				this.roadShape?.getDepth(x, z) > -RoadClearance ||
				blocked.some(polygon => isInsidePolygon(x, z, polygon)), size);
			this.poles.push(...lights.map(light => ({...light, y: 0, type: <const>'trafficLight'})));
			// The scooters come later and keep clear of these
			this.poles.push(...getRoadside(paths, [...this.paving.walks, ...this.paving.yards, ...this.paving.tiled], blocked, this.poles, size)
				.map(thing => ({...thing, y: 0})));
			this.poles.push(...getStreetTrees(paths, blocked, this.poles, size)
				// in town only, like the poles: a country road is not lined with them
				.filter(tree => isNearBuilding(tree.x, tree.z) && !hidesTrafficLight(tree, lights))
				.map(tree => ({...tree, y: 0, type: <const>'tree'})));
			this.scooters = this.createScooters(paths);
			const mapped = this.collection.areas.flatMap(({rings}) => rings.map(({nodes}) => nodes.map(node => <[number, number]>[
				node.x / this.mercatorScale, node.y / this.mercatorScale
			])));
			this.poles.push(...getWeeds(isNearBuilding, paths, [...mapped, ...this.paving.walks, ...this.paving.yards, ...this.paving.tiled, ...this.bayPads], [...this.poles, ...this.scooters], size, this.tileX * 65536 + this.tileY)
				.map(weed => ({...weed, y: 0, type: <const>'shrubbery'})));

			if (this.roadShape) {
				const isClear = ({x, z}: {x: number; z: number}): boolean => this.roadShape.getDepth(x, z) < -RoadClearance;

				this.poles = this.poles.filter(pole => pole.type === 'trafficLight' || isClear(pole));
				this.scooters = this.scooters.filter(isClear);
				// A pole that is left out gets no height: its wires would lie at sea level, across the road
				this.wires = this.wires.filter(ends => ends.every(isClear));
			}

			return [];
		}

		const segments = new Grid<{a: [number, number]; b: [number, number]; reach: number}>();
		const areas = new Grid<[number, number][]>();
		const houseGrid = new Grid<House>();
		const houses: House[] = [];
		const maxWidths = new Map<string, number>();
		const getKey = ({points}: Path): string => [points[0], points[points.length - 1]].flat().map(Math.round).join();

		for (const path of paths) {
			// Sidewalks are separate, wider paths with the same points
			maxWidths.set(getKey(path), Math.max(maxWidths.get(getKey(path)) ?? 0, path.halfWidth));

			for (let i = 0; i < path.points.length - 1; i++) {
				const [a, b] = [path.points[i], path.points[i + 1]];
				const reach = path.halfWidth + path.clearance;

				segments.add(
					{a, b, reach},
					Math.min(a[0], b[0]) - reach, Math.min(a[1], b[1]) - reach,
					Math.max(a[0], b[0]) + reach, Math.max(a[1], b[1]) + reach
				);
			}
		}

		// Everything drawn on the map stays: buildings, water, fields, woods, parks, parking lots
		for (const area of this.collection.areas) {
			for (const ring of area.rings) {
				const polygon = ring.nodes.map(node => <[number, number]>[
					node.x / this.mercatorScale, node.y / this.mercatorScale
				]);
				const xs = polygon.map(p => p[0]);
				const zs = polygon.map(p => p[1]);

				areas.add(polygon, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
			}
		}

		const fits = (house: House): boolean => {
			const corners = [[-1, 0], [1, 0], [1, -HouseDepth], [-1, -HouseDepth]]
				.map(([x, z]) => this.toWorld(house, x * HouseWidth / 2, z));
			const xs = corners.map(c => c[0]);
			const zs = corners.map(c => c[1]);
			const box: [number, number, number, number] = [
				Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)
			];

			// A house belongs to one tile only
			if (box[0] < 0 || box[1] < 0 || box[2] > size || box[3] > size) {
				return false;
			}

			for (const {a, b, reach} of segments.find(...box)) {
				if (segmentTouchesBox(
					...this.toLocal(house, ...a), ...this.toLocal(house, ...b),
					HouseWidth / 2 + reach, -HouseDepth - reach, reach
				)) {
					return false;
				}
			}

			for (const polygon of areas.find(...box)) {
				for (const x of [-0.5, 0, 0.5]) {
					for (const z of [0, 0.25, 0.5, 0.75, 1]) {
						if (isInsidePolygon(...this.toWorld(house, x * HouseWidth, -z * HouseDepth), polygon)) {
							return false;
						}
					}
				}

				for (let i = 0; i < polygon.length - 1; i++) {
					if (segmentTouchesBox(
						...this.toLocal(house, ...polygon[i]), ...this.toLocal(house, ...polygon[i + 1]),
						HouseWidth / 2, -HouseDepth, 0
					)) {
						return false;
					}
				}
			}

			for (const other of houseGrid.find(...box)) {
				// Shrunk a little: neighbors share a wall
				const e = 0.05;
				const ring = [[-1, 0], [1, 0], [1, -1], [-1, -1], [-1, 0]].map(([x, z]) => this.toLocal(
					house, ...this.toWorld(other, x * (HouseWidth / 2 - e), z === 0 ? -e : e - HouseDepth)
				));

				if (Math.max(Math.abs(ring[0][0] + ring[2][0]) / 2 / (HouseWidth / 2), Math.abs((ring[0][1] + ring[2][1]) / 2 + HouseDepth / 2) / (HouseDepth / 2)) < 0.9) {
					return false;
				}

				for (let i = 0; i < 4; i++) {
					if (segmentTouchesBox(
						ring[i][0], ring[i][1], ring[i + 1][0], ring[i + 1][1],
						HouseWidth / 2 - e, -HouseDepth + e, -e
					)) {
						return false;
					}
				}
			}

			houseGrid.add(house, ...box);

			return true;
		};

		// Wide roads first: they get the corners
		roads.sort((a, b) => b.halfWidth - a.halfWidth || a.id - b.id);

		for (const road of roads) {
			const setback = (maxWidths.get(getKey(road)) ?? road.halfWidth) + Setback;

			for (const side of [-1, 1]) {
				const [startX, startZ] = road.points[0];
				const rnd = new SeededRandom(Math.floor(
					(road.id % 1e6) * 7 + side * 3 + startX * 13 + startZ * 29 + this.tileX * 31 + this.tileY * 17
				));
				const between = ([min, max]: [number, number]): number => min + rnd.generate() * (max - min);
				let rowLeft = Math.round(between(RowLength));
				let previous = -1;

				for (let i = 0; i < road.points.length - 1; i++) {
					const [ax, az] = road.points[i];
					const [bx, bz] = road.points[i + 1];
					const length = Math.hypot(bx - ax, bz - az);
					const dx = (bx - ax) / length;
					const dz = (bz - az) / length;
					const nx = -dz * side;
					const nz = dx * side;
					let position = i === 0 ? CornerClearance : 0;

					while (position + HouseWidth <= length) {
						if (rowLeft === 0) {
							position += between(AlleyWidth);
							rowLeft = Math.round(between(RowLength));
							previous = -1;
							continue;
						}

						const center = position + HouseWidth / 2;
						const x = ax + dx * center + nx * setback;
						const z = az + dz * center + nz * setback;

						if (rnd.generate() > density(x, z)) {
							position += HouseWidth * (1 + Math.floor(rnd.generate() * 4));
							previous = -1;
							continue;
						}

						const isRepeated = previous !== -1 && rnd.generate() < RepeatProbability;
						const recipe = isRepeated ? previous : this.pickRecipe(rnd, RoadClasses[road.roadClass]);
						const house: House = {x, z, fx: -nx, fz: -nz, recipe, y: 0};

						if (fits(house)) {
							houses.push(house);
							position += HouseWidth;
							previous = recipe;
							--rowLeft;
						} else {
							position += RetryStep;
							previous = -1;
						}
					}
				}
			}
		}

		return houses;
	}

	private pickRecipe(rnd: SeededRandom, tallShare: number): number {
		const random = rnd.generate();
		const floors = random < tallShare ? 3 : (random < tallShare + (1 - tallShare) * 0.65 ? 2 : 1);
		const candidates = HouseRecipes.map((_, i) => i).filter(i => HouseRecipes[i].floors.length === floors);

		return candidates[Math.floor(rnd.generate() * candidates.length)];
	}

	/** Is there a building drawn on the map within EvidenceDistance? Measured to the outline */
	private getBuildingTest(): (x: number, z: number) => boolean {
		const walls = new Grid<[number, number, number, number]>();

		for (const {descriptor, rings} of this.collection.areas) {
			if (descriptor.type !== 'building' && descriptor.type !== 'buildingPart') {
				continue;
			}

			for (const {nodes} of rings) {
				for (let i = 0; i < nodes.length - 1; i++) {
					const [ax, az, bx, bz] = [nodes[i].x, nodes[i].y, nodes[i + 1].x, nodes[i + 1].y]
						.map(v => v / this.mercatorScale);

					walls.add([ax, az, bx, bz], Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
				}
			}
		}

		return (x, z) => {
			const d = EvidenceDistance;

			for (const [ax, az, bx, bz] of walls.find(x - d, z - d, x + d, z + d)) {
				const [dx, dz] = [bx - ax, bz - az];
				const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

				if (Math.hypot(ax + dx * t - x, az + dz * t - z) <= d) {
					return true;
				}
			}

			return false;
		};
	}

	/** Chance that a lot is built on, from how many roads there are around it */
	private getDensityMap(roads: Path[], size: number): (x: number, z: number) => number {
		const count = Math.ceil(size / 100);
		const cell = size / count;
		const lengths = new Float64Array(count * count);

		for (const {points} of roads) {
			for (let i = 0; i < points.length - 1; i++) {
				const length = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
				const steps = Math.ceil(length / 10);

				for (let j = 0; j < steps; j++) {
					const t = (j + 0.5) / steps;
					const x = Math.floor((points[i][0] + (points[i + 1][0] - points[i][0]) * t) / cell);
					const z = Math.floor((points[i][1] + (points[i + 1][1] - points[i][1]) * t) / cell);

					if (x >= 0 && z >= 0 && x < count && z < count) {
						lengths[x * count + z] += length / steps;
					}
				}
			}
		}

		return (px, pz) => {
			const radius = (DensityCells - 1) / 2;
			const cx = Math.floor(px / cell);
			const cz = Math.floor(pz / cell);
			let length = 0;
			let area = 0;

			for (let x = Math.max(0, cx - radius); x <= Math.min(count - 1, cx + radius); x++) {
				for (let z = Math.max(0, cz - radius); z <= Math.min(count - 1, cz + radius); z++) {
					length += lengths[x * count + z];
					area += cell * cell;
				}
			}

			// m per m² to km per km²
			const density = area > 0 ? length / area * 1000 : 0;

			return Math.min(1, Math.max(0, (density - RuralDensity) / (TownDensity - RuralDensity))) * 0.96;
		};
	}
}
