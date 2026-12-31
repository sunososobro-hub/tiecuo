import Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import CombinedVectorFeatureProvider from "~/lib/tile-processing/vector/providers/CombinedVectorFeatureProvider";
import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import VectorNodeHandler from "~/lib/tile-processing/tile3d/handlers/VectorNodeHandler";
import VectorPolylineHandler from "~/lib/tile-processing/tile3d/handlers/VectorPolylineHandler";
import BankHandler from "~/lib/tile-processing/tile3d/handlers/BankHandler";
import VectorAreaHandler from "~/lib/tile-processing/tile3d/handlers/VectorAreaHandler";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import Tile3DProjectedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import Tile3DExtrudedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DExtrudedGeometry";
import {applyMercatorFactorToExtrudedFeatures} from "~/lib/tile-processing/tile3d/utils";
import Tile3DHuggingGeometry from "~/lib/tile-processing/tile3d/features/Tile3DHuggingGeometry";
import RoadGraph from "~/lib/road-graph/RoadGraph";
import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import Intersection from "~/lib/road-graph/Intersection";
import {FeatureProvider} from "~/lib/tile-processing/types";
import Tile3DLabel from "~/lib/tile-processing/tile3d/features/Tile3DLabel";
import {mergeTypedArrays} from "~/lib/tile-processing/typedArrays";
import MathUtils from "~/lib/math/MathUtils";
import Road from "~/lib/road-graph/Road";
import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import getJudgedLines, {isDitch} from "~/lib/tile-processing/tile3d/judgedLines";
import DitchHandler, {isDitchGround} from "~/lib/tile-processing/tile3d/handlers/DitchHandler";
import WaterFlow, {WaterOnTile} from "~/lib/tile-processing/tile3d/flow";
import ShoreHandler from "~/lib/tile-processing/tile3d/handlers/ShoreHandler";
import PowerlineHandler from "~/lib/tile-processing/tile3d/handlers/PowerlineHandler";
import Tile3DTerrainMaskGeometry from "~/lib/tile-processing/tile3d/features/Tile3DTerrainMaskGeometry";
import VectorNode from "~/lib/tile-processing/vector/features/VectorNode";
import {OMBBResult} from "~/lib/tile-processing/tile3d/builders/Tile3DMultipolygon";
import Vec2 from "~/lib/math/Vec2";
import Vec3 from "~/lib/math/Vec3";
import layQuays from "~/lib/tile-processing/tile3d/quays";
import layShoreGravel from "~/lib/tile-processing/tile3d/shoreGravel";
import ShoreGravelHandler from "~/lib/tile-processing/tile3d/handlers/ShoreGravelHandler";
import separateBuildings from "~/lib/tile-processing/tile3d/taiwan/separate";
import splitRowHouses from "~/lib/tile-processing/tile3d/taiwan/rowHouses";
import RoadSurfaceHandler from "~/lib/tile-processing/tile3d/taiwan/RoadSurfaceHandler";
import TaiwanTownHandler from "~/lib/tile-processing/tile3d/taiwan/TaiwanTownHandler";
import createStreetRows from "~/lib/tile-processing/tile3d/taiwan/streetRows";
import {isSanheyuan} from "~/lib/tile-processing/tile3d/taiwan/sanheyuan";
import replaceMappedHouses, {MappedLot} from "~/lib/tile-processing/tile3d/taiwan/mappedHouses";
import isInTaiwan from "~/lib/tile-processing/tile3d/taiwan/region";
import {getHouseTest} from "~/lib/tile-processing/tile3d/taiwan/orchard";

export interface Tile3DProviderParams {
	overpassEndpoint: string;
	heightPromise: (positions: Float64Array) => Promise<Float64Array>;
	/** The same where the land is known finer (`FineLand`), NaN where it is not; only for tiles with such land */
	finePromise?: (positions: Float64Array) => Promise<Float64Array>;
	/** Cut roads into the slopes they run along (lib/earthworks). Only the new engine can draw that */
	hasEarthworks?: boolean;
	/** The woods are planted by the engine (#250): say where, instead of a tree here and there */
	isForestDense?: boolean;
	/** Paths over a bridge get a deck of their own (`footbridges.ts`) and are left out of the ground. Null where nothing draws it */
	footbridges?: FootbridgeRules;
	/** Walls that meet at less than this look round. Degrees, 30 when left out */
	smoothNormalsAngle?: number;
	/** What the game wants to know of a tile, and where it builds itself */
	hooks?: TileHooks;
}
import {isTownKind, Point} from "~/lib/tile-processing/tile3d/taiwan/shopFront";
import {CompoundReach, getCompoundOutlines, isInCompound} from "~/lib/tile-processing/tile3d/taiwan/rowHouses";

import getForestRoom from "~/lib/tile-processing/tile3d/forestRoom";
import getWaterMap from "~/lib/tile-processing/tile3d/waterMap";
import {FootbridgeRules, getBridgePieces} from "~/lib/tile-processing/tile3d/bridges";
import getFootbridges from "~/lib/tile-processing/tile3d/footbridges";
import RoadSpace from "~/lib/tile-processing/tile3d/taiwan/roadSpace";
import Earthworks from "~/lib/earthworks/Earthworks";
import createBumps from "~/lib/earthworks/bumps";
import LandHeights from "~/lib/earthworks/landHeights";
import FineLand from "~/lib/earthworks/fineLand";
import type Coast from "~/lib/earthworks/coast";
import getCoast, {BarrierTypes, getShoreOnTile, moveShore, ShoreOnTile} from "~/lib/tile-processing/tile3d/coastSource";
import getQuayWalls from "~/lib/tile-processing/tile3d/quayWalls";
import getQuayFittings from "~/lib/tile-processing/tile3d/quayFittings";
import getArmourOnTile, {getArmourFootprint} from "~/lib/tile-processing/tile3d/armourOnTile";
import stampArmour from "~/lib/tile-processing/tile3d/armourMap";
import levelSea, {reachWalls} from "~/lib/tile-processing/tile3d/seaSurface";
import getRoadStrips from "~/lib/earthworks/roadStrips";
import {useEarthworks} from "~/lib/tile-processing/tile3d/builders/earthworksCutter";
import keepOffRoads, {getClearance} from "~/lib/tile-processing/tile3d/taiwan/keepOffRoads";
import type {TileHooks, TileRoad} from "~/lib/tile-processing/tile3d/hooks";

const TileSize = 611.4962158203125;
/** Ways that are made level on a slope; a footpath goes as the land goes */
const BuiltPaths = ['roadway', 'railway', 'tramway'];
/** Land that grows wild: its banks are uneven. All other areas are built on, wet or tilled */
const WildLand = ['forest', 'grass', 'shrubbery', 'rock', 'sand'];
/** Rivers and streams of tiles around the ones being built: every one is asked for by up to eight others */
const WaterOfTiles: Map<string, Promise<WaterOnTile & {shore: ShoreOnTile}>> = new Map();
const MaxWaterOfTiles = 100;
/** The eight tiles around one */
const Around = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
/** A road further from a house than this has no say in which wall is its front. Meters */
const FrontRoadReach = 60;
const ArcadeRoadClasses = ['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'];

export default class Tile3DFromVectorProvider implements FeatureProvider<Tile3DFeatureCollection> {
	private readonly vectorProvider: CombinedVectorFeatureProvider;
	private readonly params: Tile3DProviderParams;

	public constructor(params: Tile3DProviderParams) {
		this.params = params;
		this.vectorProvider = new CombinedVectorFeatureProvider(params);
	}

	public async getCollection(
		{
			x,
			y,
			zoom
		}: {
			x: number;
			y: number;
			zoom: number;
		}
	): Promise<Tile3DFeatureCollection> {
		const vectorTile = await this.vectorProvider.getCollection({x, y, zoom});

		Tile3DFromVectorProvider.transformVectorFeaturesToWorldSpace(vectorTile, x, y, zoom);

		const shore = getShoreOnTile(vectorTile);
		// Before anything changes the lines (#686)
		const roadBridges = getBridgePieces(
			vectorTile.bridges ?? [], vectorTile.polylines, 40075016.68 / (1 << zoom), MathUtils.getMercatorScaleFactorForTile(x, y, zoom)
		);
		const footbridges = this.params.footbridges ? getFootbridges(
			vectorTile.bridges ?? [], vectorTile.polylines, vectorTile.areas,
			40075016.68 / (1 << zoom), MathUtils.getMercatorScaleFactorForTile(x, y, zoom), this.params.footbridges
		) : null;
		const bridges = footbridges ? mergeTypedArrays(Float32Array, [roadBridges, footbridges.pieces]) : roadBridges;

		const {lat, lon} = MathUtils.tile2degrees(x + 0.5, y + 0.5, zoom);
		// The current goes by the lines as mapped, as the tiles around do
		const waterways = vectorTile.polylines.filter(({descriptor}) => descriptor.type === 'waterway');

		if (isInTaiwan(lat, lon)) {
			vectorTile.polylines = await getJudgedLines(vectorTile, this.vectorProvider, x, y, zoom,
				(tile, tx, ty) => Tile3DFromVectorProvider.transformVectorFeaturesToWorldSpace(tile, tx, ty, zoom));
		}

		const ground = footbridges ? vectorTile.polylines.filter(line => !footbridges.isRaised(line)) : vectorTile.polylines;

		vectorTile.areas = footbridges ? vectorTile.areas.filter(area => !footbridges.isOutline(area)) : vectorTile.areas;
		vectorTile.areas = layQuays({...vectorTile, polylines: ground}, MathUtils.getMercatorScaleFactorForTile(x, y, zoom));

		const {isForestDense, hooks = {}} = this.params;
		// As the map has it, with the viaducts: no tree stands where one goes over
		const woods = {...vectorTile};

		vectorTile.polylines = ground;

		let extruded = vectorTile.areas;
		let mappedLots: MappedLot[] = [];
		let roadSurface: RoadSurfaceHandler = null;

		if (isInTaiwan(lat, lon)) {
			const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
			// Before anything reads the outlines: no two houses share ground
			vectorTile.areas = separateBuildings(vectorTile.areas, scale);
			const street = createStreetRows(vectorTile.areas, vectorTile.polylines, x, y, scale);
			vectorTile.areas = street.areas;
			vectorTile.polylines = street.polylines;
			vectorTile.areas = splitRowHouses(vectorTile.areas, vectorTile.polylines, scale, area => {
				// A courtyard house (sanheyuan.ts) stays in one piece
				const nodes = area.rings[0].nodes.slice(1);

				return area.rings.length === 1 &&
					isSanheyuan(nodes.map(n => [n.x / scale, n.y / scale]));
			});
			({areas: extruded, lots: mappedLots} = replaceMappedHouses(vectorTile.areas, vectorTile.polylines, x, y, scale));
			mappedLots = mappedLots.concat(street.lots);
			// Not extruded, but poles and scooters keep clear of them
			vectorTile.areas = vectorTile.areas.concat(street.lotAreas);
			roadSurface = new RoadSurfaceHandler(vectorTile, scale);
			vectorTile.polylines = vectorTile.polylines.filter(line => !roadSurface.isViaduct(line));
		}

		let roadSpace: RoadSpace = null;

		if (isInTaiwan(lat, lon)) {
			// Before the wires are strung, so that they follow the poles
			roadSpace = Tile3DFromVectorProvider.getRoadSpace(vectorTile, x, y, zoom);
			Tile3DFromVectorProvider.movePowerNodes(vectorTile, roadSpace, MathUtils.getMercatorScaleFactorForTile(x, y, zoom));
		}

		const coarse = this.params.hasEarthworks ? await this.getLand(x, y, zoom) : null;
		const land = coarse && await this.getFineLand(coarse, x, y, zoom) || coarse;
		const coast = land && isInTaiwan(lat, lon) ? await this.getCoast(vectorTile, shore, land, x, y, zoom) : null;
		const earthworks = land ? await this.getEarthworks(vectorTile, coast, land, coarse, x, y, zoom) : null;
		const heightPromise = earthworks ? this.getHeightsOn(earthworks, x, y, zoom) : this.params.heightPromise;
		const flow = await this.getWaterFlow({...vectorTile, polylines: waterways}, x, y, zoom);


		// Where the game has a building of its own. Those of the map still count as buildings for the town around
		if (hooks.isTaken) {
			const offset = MathUtils.tile2meters(x, y + 1, zoom);
			const isThere = (px: number, pz: number): boolean => hooks.isTaken(px + offset.x, pz + offset.y);

			extruded = extruded.filter(({descriptor, rings}) => !(
				(descriptor.type === 'building' || descriptor.type === 'buildingPart') && isThere(
					rings[0].nodes.reduce((sum, node) => sum + node.x, 0) / rings[0].nodes.length,
					rings[0].nodes.reduce((sum, node) => sum + node.y, 0) / rings[0].nodes.length
				)
			));
			mappedLots = mappedLots.filter(lot => !isThere(lot.x, lot.z));
		}

		if (isForestDense) {
			extruded = extruded.filter(({descriptor}) => descriptor.type !== 'forest');
		}

		// Replaced houses are not extruded, but still count as buildings for the town around them
		const handlers = Tile3DFromVectorProvider.createHandlersFromVectorFeatureCollection(
			{...vectorTile, areas: extruded}, flow, this.params
		);

		if (roadSurface) {
			handlers.push(roadSurface, new TaiwanTownHandler(vectorTile, x, y, false, mappedLots, roadSurface.shape, () => roadSurface.getKerbLines(), shore));
		}

		if (isInTaiwan(lat, lon)) {
			handlers.push(new BankHandler(vectorTile.polylines));
		}

		if (coast) {
			// Shingle where the map says nothing between a road and the sea (#780)
			handlers.push(new ShoreGravelHandler(layShoreGravel(
				vectorTile, [shore, ...await this.getShoreAround(x, y, zoom)], coast, MathUtils.getMercatorScaleFactorForTile(x, y, zoom))));
		}

		Tile3DFromVectorProvider.updateFeaturesMercatorScale(handlers, x, y, zoom);
		Tile3DFromVectorProvider.applyTaiwanStyle(handlers, x, y, zoom);
		Tile3DFromVectorProvider.addShopFronts(handlers, vectorTile, x, y, zoom);
		Tile3DFromVectorProvider.clearOrchards(handlers, vectorTile, x, y, zoom);
		if (isInTaiwan(lat, lon)) {
			Tile3DFromVectorProvider.planConstructionSites(handlers, vectorTile, x, y, zoom);
		}
		await Tile3DFromVectorProvider.updateFeaturesHeight(handlers, heightPromise);
		Tile3DFromVectorProvider.addRoadGraphToHandlers(handlers, roadSurface !== null);

		const collection = useEarthworks(earthworks, () => Tile3DFromVectorProvider.getCollectionFromHandlers(x, y, zoom, handlers));

		let isClearOfRoads: (at: [number, number]) => boolean;
		let armour: Awaited<ReturnType<typeof getArmourOnTile>> = [];

		if (roadSurface) {
			const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
			// Again with what is paved beside the roads: corners of junctions and the middle of divided roads
			const space = Tile3DFromVectorProvider.getRoadSpace(vectorTile, x, y, zoom, roadSurface.shape.fills);

			collection.instances = await keepOffRoads(collection.instances, space, scale, heightPromise);
			isClearOfRoads = ([px, pz]): boolean => space.gap(px / scale, pz / scale) > 0.3;
		}

		applyMercatorFactorToExtrudedFeatures(collection.extruded, x, y, zoom);
		collection.forestRoom = isForestDense ?
			getForestRoom(woods, MathUtils.getMercatorScaleFactorForTile(x, y, zoom), collection.projected) : null;

		if (coast) {
			const roads = vectorTile.polylines.filter(({descriptor}) => descriptor.type === 'path' && descriptor.pathType === 'roadway')
				.map(({nodes}) => nodes.map((n): [number, number] => [n.x, n.y]));
			const walls = getQuayWalls(coast, TileSize, MathUtils.getMercatorScaleFactorForTile(x, y, zoom), roads);

			// A ditch lies on the land all the way down
			levelSea(collection.projected.filter(feature => !isDitchGround(feature)), coast);
			// The sea and its quays have heights of their own: a tile of the coast looks the same from everywhere (#948)
			collection.projected.forEach(feature => delete feature.far);
			collection.hugging.push(...(walls ? [walls] : []));
			collection.instances.push(...await getQuayFittings(
				coast, TileSize, MathUtils.getMercatorScaleFactorForTile(x, y, zoom), heightPromise, isClearOfRoads
			));
			// Tetrapods on the side of the sea of breakwaters (#1069)
			armour = await getArmourOnTile(
				shore, await this.getShoreAround(x, y, zoom), coast, heightPromise, isClearOfRoads,
				x, y, TileSize, MathUtils.getMercatorScaleFactorForTile(x, y, zoom)
			);
			collection.instances.push(...armour);
		}

		collection.water = getWaterMap(collection.projected, coast && ((px, pz): boolean => coast.isBelowWall(px, pz)));
		// Nobody walks, wades or drives into them
		stampArmour(collection.water, armour.map(getArmourFootprint), TileSize);

		if (coast) {
			reachWalls(collection.projected, coast);
		}

		collection.roads = hooks.packRoads?.(Tile3DFromVectorProvider.getRoads(vectorTile, x, y, zoom));
		collection.earthworks = earthworks?.getBuffers();
		collection.bridges = bridges;

		return collection;
	}

	/** Height of the untouched land, in Mercator meters */
	private async getLand(x: number, y: number, zoom: number): Promise<(px: number, pz: number) => number> {
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
		const land = await LandHeights.load(this.params.heightPromise);

		return (px, pz) => land.getAt(px, pz) * scale;
	}

	/** The same land with what is known finer; null where nothing is */
	private async getFineLand(
		coarse: (px: number, pz: number) => number, x: number, y: number, zoom: number
	): Promise<(px: number, pz: number) => number> {
		const fine = this.params.finePromise ? await FineLand.load(this.params.finePromise) : null;
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);

		return fine && ((px, pz): number => {
			const height = fine.getAt(px, pz);

			return height === null ? coarse(px, pz) : height * scale;
		});
	}

	/** Where the land meets the sea; null where it does not */
	private async getCoast(
		collection: VectorFeatureCollection, shore: ShoreOnTile, getNatural: (px: number, pz: number) => number, x: number, y: number, zoom: number
	): Promise<Coast> {
		if (shore.water.length + shore.basins.length + shore.ports.length === 0) {
			return null;
		}

		const around = await this.getShoreAround(x, y, zoom);

		return getCoast(collection, shore, around, getNatural, MathUtils.getMercatorScaleFactorForTile(x, y, zoom));
	}

	/** The shore of the eight tiles around, moved to where they lie */
	private getShoreAround(x: number, y: number, zoom: number): Promise<ShoreOnTile[]> {
		return Promise.all(Around.map(async ([dx, dy]) =>
			moveShore((await this.getWaterOfTile(x + dx, y + dy, zoom)).shore, -dy * TileSize, dx * TileSize)
		));
	}

	/** How the roads and the shore change the land; null where it is flat enough. `getCoarse`: the land as it is drawn without them */
	private async getEarthworks(
		collection: VectorFeatureCollection, coast: Coast, getNatural: (px: number, pz: number) => number,
		getCoarse: (px: number, pz: number) => number, x: number, y: number, zoom: number
	): Promise<Earthworks> {
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
		const roads = collection.polylines
			.filter(({descriptor}) => descriptor.type === 'path' && BuiltPaths.includes(descriptor.pathType))
			.map(({descriptor, nodes}) => ({
				points: nodes.map((node): [number, number] => [node.x, node.y]),
				halfWidth: (descriptor.width || 6) / 2 * scale * (descriptor.pathType === 'roadway' ? 1 : 2)
			}));
		const offset = MathUtils.tile2meters(x, y + 1, zoom);
		const getBump = createBumps(offset.x, offset.y, {
			areas: collection.areas
				.filter(({descriptor}) => !WildLand.includes(descriptor.type))
				.map(({rings}) => rings.map(({nodes}) => nodes.map((node): [number, number] => [node.x, node.y]))),
			lines: collection.polylines
				.filter(({descriptor}) => descriptor.type !== 'powerLine' && !(descriptor.type === 'path' && BuiltPaths.includes(descriptor.pathType)))
				.map(({descriptor, nodes}) => ({
					points: nodes.map((node): [number, number] => [node.x, node.y]), halfWidth: (descriptor.width || 1) / 2 * scale
				}))
		});
		const getHeight = coast ? (px: number, pz: number): number => coast.getHeight(px, pz) : getNatural;
		const earthworks = new Earthworks(getRoadStrips(roads, TileSize, getHeight, coast), getNatural, getBump, coast,
			getNatural === getCoarse ? null : (px, pz): number => getNatural(px, pz) - getCoarse(px, pz));

		return earthworks.isEmpty ? null : earthworks;
	}

	/** Meters, on the changed land */
	private getHeightsOn(earthworks: Earthworks, x: number, y: number, zoom: number): Tile3DProviderParams['heightPromise'] {
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);

		return async positions => {
			const changes = Array.from({length: positions.length / 2}, (_, i) =>
				earthworks.getChange(positions[i * 2], positions[i * 2 + 1]) / scale);

			// The positions are gone after this
			return (await this.params.heightPromise(positions)).map((height, i) => height + changes[i]);
		};
	}

	private getWaterFlow(collection: VectorFeatureCollection, x: number, y: number, zoom: number): Promise<WaterFlow> {
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
		const loadAround = (): Promise<WaterOnTile[]> => Promise.all(
			Around.map(async ([dx, dy]) => {
				const {lines, areas} = await this.getWaterOfTile(x + dx, y + dy, zoom);
				const move = ([px, pz]: Point): Point => [px - dy * TileSize, pz + dx * TileSize];

				return {
					lines: lines.map(line => ({...line, points: line.points.map(move)})),
					areas: areas.map(rings => rings.map(ring => ring.map(move)))
				};
			})
		);
		const own = Tile3DFromVectorProvider.getWater(collection, scale);

		return WaterFlow.create(own, loadAround, this.params.heightPromise, TileSize, scale);
	}

	private getWaterOfTile(x: number, y: number, zoom: number): Promise<WaterOnTile & {shore: ShoreOnTile}> {
		const key = `${zoom}/${x}/${y}`;
		let water = WaterOfTiles.get(key);

		if (!water) {
			water = this.vectorProvider.getFeaturesOfTypes(x, y, zoom, ['water', 'waterway', 'harbourBasin', 'harbourLand', ...BarrierTypes]).then(collection => {
				Tile3DFromVectorProvider.transformVectorFeaturesToWorldSpace(collection, x, y, zoom);

				return {
					...Tile3DFromVectorProvider.getWater(collection, MathUtils.getMercatorScaleFactorForTile(x, y, zoom)),
					shore: getShoreOnTile(collection)
				};
			}).catch(() => {
				// Outside the map, or the server cannot be reached: the river goes by what is on its own tile
				WaterOfTiles.delete(key);

				return {lines: [], areas: [], shore: getShoreOnTile({areas: []})};
			});
			WaterOfTiles.set(key, water);

			if (WaterOfTiles.size > MaxWaterOfTiles) {
				WaterOfTiles.delete(WaterOfTiles.keys().next().value);
			}
		}

		return water;
	}

	private static getWater({polylines, areas}: VectorFeatureCollection, scale: number): WaterOnTile {
		return {
			lines: polylines
				.filter(({descriptor, nodes}) => descriptor.type === 'waterway' && nodes.length > 1)
				.map(({descriptor, nodes, osmReference}, i) => ({
					id: osmReference?.id ? `${osmReference.type}/${osmReference.id}` : `${nodes[0].x}/${nodes[0].y}/${i}`,
					points: nodes.map((node): Point => [node.x, node.y]),
					halfWidth: descriptor.width / 2 * scale
				})),
			areas: areas
				.filter(({descriptor}) => descriptor.type === 'water')
				.map(({rings}) => rings.map(({nodes}) => nodes.map((node): Point => [node.x, node.y])))
		};
	}

	/** Every carriageway of the tile, in the coordinates of the tile */
	private static getRoads(collection: VectorFeatureCollection, x: number, y: number, zoom: number): TileRoad[] {
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);

		return collection.polylines
			.filter(({descriptor}) => descriptor.pathType === 'roadway')
			.map(({descriptor, nodes}) => ({
				roadClass: descriptor.roadClass,
				points: nodes.map((node): [number, number] => [node.x, node.y]),
				half: (descriptor.width || 6) / 2 * scale,
				oneway: descriptor.lanesBackward === 0 || descriptor.lanesForward === 0
			}));
	}

	/** The carriageways of a tile and what nothing is pushed into, in metres (roadSpace.ts) */
	private static getRoadSpace(
		collection: VectorFeatureCollection,
		x: number,
		y: number,
		zoom: number,
		fills: Point[][] = []
	): RoadSpace {
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
		const toMeters = (nodes: {x: number; y: number}[]): Point[] => nodes.map(n => <Point>[n.x / scale, n.y / scale]);
		const roads = collection.polylines
			.filter(({descriptor}) => descriptor.type === 'path' && descriptor.pathType === 'roadway')
			.map(({descriptor, nodes}) => ({points: toMeters(nodes), halfWidth: (descriptor.width || 6) / 2}));
		const outlines = (types: string[]): Point[][] => collection.areas
			.filter(a => types.includes(a.descriptor.type))
			.flatMap(a => a.rings.map(r => toMeters(r.nodes)));

		return new RoadSpace(
			roads,
			outlines(['roadway', 'roadwayIntersection']).concat(fills),
			outlines(['building', 'buildingPart', 'water'])
		);
	}

	/** Poles and towers of the map that are on a road step aside, with the ends of the lines that hang from them */
	private static movePowerNodes(collection: VectorFeatureCollection, space: RoadSpace, scale: number): void {
		const lines = collection.polylines.filter(p => p.descriptor.type === 'powerLine').flatMap(p => p.nodes);

		collection.nodes = collection.nodes.filter(node => {
			const type = node.descriptor?.type;

			if (type !== 'utilityPole' && type !== 'transmissionTower') {
				return true;
			}

			const [x, y] = [node.x, node.y];
			const to = space.place(x / scale, y / scale, getClearance(type));

			if (!to) {
				return false;
			}

			if (to[0] !== x / scale || to[1] !== y / scale) {
				for (const end of [node, ...lines.filter(end => end !== node && end.x === x && end.y === y)]) {
					end.x = to[0] * scale;
					end.y = to[1] * scale;
				}
			}

			return true;
		});
	}

	private static createHandlersFromVectorFeatureCollection(
		collection: VectorFeatureCollection, flow: WaterFlow, {smoothNormalsAngle, hooks}: Tile3DProviderParams
	): Handler[] {
		const handlers: Handler[] = [];

		for (const feature of collection.nodes) {
			handlers.push(new VectorNodeHandler(feature));
		}

		for (const feature of collection.polylines) {
			handlers.push(new VectorPolylineHandler(feature));
		}

		for (const feature of collection.areas) {
			handlers.push(new VectorAreaHandler(feature, smoothNormalsAngle, hooks?.flagBuilding));
		}

		handlers.push(new PowerlineHandler(collection));
		handlers.push(new ShoreHandler({...collection, polylines: collection.polylines.filter(line => !isDitch(line))}, flow));
		handlers.push(new DitchHandler(collection.polylines.filter(isDitch), flow));

		return handlers;
	}

	private static transformVectorFeaturesToWorldSpace(
		collection: VectorFeatureCollection,
		x: number,
		y: number,
		zoom: number
	): void {
		const tileSize = 40075016.68 / (1 << zoom);

		for (const node of collection.nodes) {
			this.transformVectorNodeToWorldSpace(node, tileSize);
		}

		for (const polyline of collection.polylines) {
			for (const node of polyline.nodes) {
				this.transformVectorNodeToWorldSpace(node, tileSize);
			}
		}

		for (const {nodes} of collection.bridges ?? []) {
			for (const node of nodes) {
				this.transformVectorNodeToWorldSpace(node, tileSize);
			}
		}

		for (const barrier of collection.seaBarriers ?? []) {
			for (const {nodes} of barrier.type === 'area' ? barrier.rings : [barrier]) {
				for (const node of nodes) {
					this.transformVectorNodeToWorldSpace(node, tileSize);
				}
			}
		}

		for (const area of collection.areas) {
			if (area.descriptor.ombb) {
				this.transformOMBBToWorldSpace(area, x, y, zoom);
			}

			if (area.descriptor.poi) {
				this.transformPOIToWorldSpace(area, x, y, zoom);
			}

			for (const ring of area.rings) {
				for (const node of ring.nodes) {
					this.transformVectorNodeToWorldSpace(node, tileSize);
				}
			}
		}
	}

	private static transformOMBBToWorldSpace(
		vectorArea: VectorArea,
		x: number,
		y: number,
		zoom: number
	): void {
		const source: OMBBResult = vectorArea.descriptor.ombb;
		const target: OMBBResult = [new Vec2(), new Vec2(), new Vec2(), new Vec2()];

		const worldSize = 40075016.68;
		const tileSize = worldSize / (1 << zoom);
		const originX = tileSize * x;
		const originY = tileSize * y;

		for (let i = 0; i < source.length; i++) {
			const x = tileSize - (source[i].y * worldSize - originY);
			const y = (source[i].x * worldSize - originX);

			target[i].set(x, y);
		}

		[target[1], target[3]] = [target[3], target[1]];

		vectorArea.descriptor.ombb = target;
	}

	private static transformPOIToWorldSpace(
		vectorArea: VectorArea,
		x: number,
		y: number,
		zoom: number
	): void {
		const source = vectorArea.descriptor.poi;

		const worldSize = 40075016.68;
		const tileSize = worldSize / (1 << zoom);
		const originX = tileSize * x;
		const originY = tileSize * y;

		const poiX = tileSize - (source.y * worldSize - originY);
		const poiY = (source.x * worldSize - originX);
		const poiRadius = source.z * worldSize;

		vectorArea.descriptor.poi = new Vec3(poiX, poiY, poiRadius);
	}

	private static transformVectorNodeToWorldSpace(node: VectorNode, tileSize: number): void {
		const x = node.x;
		const y = node.y;

		node.x = tileSize - y;
		node.y = x;
	}

	private static addRoadGraphToHandlers(handlers: Handler[], hasRoadSurface: boolean): void {
		const graph = new RoadGraph();
		const roadIntersectionMaterials = new Map<Road, VectorAreaDescriptor['intersectionMaterial']>();

		for (const handler of handlers) {
			handler.setRoadGraph(graph);

			if (handler instanceof VectorPolylineHandler) {
				const road = handler.getGraphRoad();

				if (road !== null) {
					roadIntersectionMaterials.set(road, handler.getIntersectionMaterial());
				}
			}
		}

		graph.initIntersections();

		if (hasRoadSurface) {
			// It paves the junctions itself, and the roads run on below that
			graph.skipIntersections();
			return;
		}

		this.addIntersectionPolygonsToHandlers(graph, handlers, roadIntersectionMaterials);
	}

	private static addIntersectionPolygonsToHandlers(
		graph: RoadGraph,
		handlers: Handler[],
		intersectionMaterials: Map<Road, VectorAreaDescriptor['intersectionMaterial']>
	): void {
		const intersectionPolygons = graph.buildIntersectionPolygons(0);

		for (const {intersection, polygon} of intersectionPolygons) {
			const material = this.getIntersectionMaterial(intersection, intersectionMaterials);

			if (material === null) {
				// Skip intersection if it has no material
				intersection.userData.skip = true;
				continue;
			}

			polygon.push(polygon[0]);
			polygon.reverse();

			handlers.push(new VectorAreaHandler({
				type: 'area',
				descriptor: {
					type: 'roadwayIntersection',
					intersectionMaterial: material
				},
				rings: [{
					nodes: polygon.map(p => {
						return {
							type: 'node',
							osmReference: null,
							descriptor: null,
							x: p.x,
							y: p.y,
							rotation: 0
						};
					}),
					type: VectorAreaRingType.Outer
				}],
				osmReference: null
			}));
		}
	}

	private static getIntersectionMaterial(
		intersection: Intersection,
		materialsMap: Map<Road, VectorAreaDescriptor['intersectionMaterial']>
	): VectorAreaDescriptor['intersectionMaterial'] | null {
		const frequencyTable: Record<VectorAreaDescriptor['intersectionMaterial'], number> = {
			asphalt: 0,
			concrete: 0,
			cobblestone: 0
		};
		let total: number = 0;

		for (const dir of intersection.directions) {
			const material = materialsMap.get(dir.road);

			if (material !== null) {
				++frequencyTable[material];
				++total;
			}
		}

		if (total < 3) {
			return null;
		}

		const sorted = Object.entries(frequencyTable).sort((a, b) => b[1] - a[1]);

		if (sorted[0][1] === 0) {
			return null;
		}

		return sorted[0][0] as VectorAreaDescriptor['intersectionMaterial'];
	}

	private static getCollectionFromHandlers(
		x: number,
		y: number,
		zoom: number,
		handlers: Handler[]
	): Tile3DFeatureCollection {
		const collection: Tile3DFeatureCollection = {
			x: x,
			y: y,
			zoom: zoom,
			extruded: [],
			projected: [],
			hugging: [],
			terrainMask: [],
			labels: [],
			instances: []
		};

		for (const handler of handlers) {
			const output = handler.getFeatures();

			if (output) {
				for (const feature of output) {
					if (feature === null) {
						continue;
					}

					switch (feature.type) {
						case 'instance':
							collection.instances.push(feature as Tile3DInstance);
							break;
						case 'projected':
							collection.projected.push(feature as Tile3DProjectedGeometry);
							break;
						case 'extruded':
							collection.extruded.push(feature as Tile3DExtrudedGeometry);
							break;
						case 'hugging':
							collection.hugging.push(feature as Tile3DHuggingGeometry);
							break;
						case 'mask':
							collection.terrainMask.push(feature as Tile3DTerrainMaskGeometry);
							break;
						case 'label':
							collection.labels.push(feature as Tile3DLabel);
							break;
					}
				}
			}
		}

		return collection;
	}

	private static updateFeaturesMercatorScale(features: Handler[], x: number, y: number, zoom: number): void {
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);

		for (const feature of features) {
			feature.setMercatorScale(scale);
		}
	}

	private static applyTaiwanStyle(handlers: Handler[], x: number, y: number, zoom: number): void {
		const {lat, lon} = MathUtils.tile2degrees(x + 0.5, y + 0.5, zoom);

		if (!isInTaiwan(lat, lon)) {
			return;
		}

		for (const handler of handlers) {
			if (handler instanceof VectorAreaHandler) {
				// The south-west corner of the tile, where its local coordinates start
				handler.applyTaiwanStyle(MathUtils.tile2meters(x, y + 1, zoom));
			}
		}
	}

	private static clearOrchards(
		handlers: Handler[],
		collection: VectorFeatureCollection,
		x: number,
		y: number,
		zoom: number
	): void {
		const outlines = collection.areas
			.filter(a => a.descriptor.type === 'building' || a.descriptor.type === 'buildingPart')
			.flatMap(a => a.rings.filter(r => r.type === VectorAreaRingType.Outer))
			.map(r => r.nodes.map(n => new Vec2(n.x, n.y)));
		const isHouse = getHouseTest(outlines, MathUtils.getMercatorScaleFactorForTile(x, y, zoom));

		for (const handler of handlers) {
			if (handler instanceof VectorAreaHandler || handler instanceof BankHandler) {
				handler.keepClearOfHouses(isHouse);
			}
		}
	}

	/** Shutter fronts, arcades and shop signs for the houses drawn on the map */
	private static addShopFronts(
		handlers: Handler[],
		collection: VectorFeatureCollection,
		x: number,
		y: number,
		zoom: number
	): void {
		const tileSize = 40075016.68 / (1 << zoom);
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
		const roadLines = collection.polylines
			.filter(p => p.descriptor.type === 'path' && p.descriptor.pathType === 'roadway');
		const roads = roadLines.map(p => p.nodes.map(node => <Point>[node.x, node.y]));
		const compounds = getCompoundOutlines(collection.areas, scale);
		// Arcades are for streets of a town, not for lanes into a yard
		const arcadeRoads = roadLines.filter(p => ArcadeRoadClasses.includes(p.descriptor.roadClass)).map(p => ({
			points: p.nodes.map(node => <Point>[node.x, node.y]),
			halfWidth: (p.descriptor.width || 2) / 2
		}));

		const getBox = (points: Point[]): number[] => [0, 1].flatMap(k => {
			const values = points.map(p => p[k]);

			return [Math.min(...values), Math.max(...values)];
		});
		const roadBoxes = new Map(roads.map(points => [points, getBox(points)]));
		const arcadeBoxes = new Map(arcadeRoads.map(road => [road, getBox(road.points)]));

		collection.areas.forEach(area => {
			const nodes = area.rings[0]?.nodes;

			if (area.descriptor.type !== 'building' || !nodes?.length) {
				return;
			}

			if (!isTownKind(area.descriptor.buildingKind) && isInCompound([nodes[0].x, nodes[0].y], compounds, roadLines, CompoundReach * scale)) {
				return;
			}

			const handler = handlers.find(h => h instanceof VectorAreaHandler && h.isFor(area));

			const [minX, maxX, minZ, maxZ] = getBox(nodes.map(node => [node.x, node.y]));
			const reach = FrontRoadReach * scale;
			const isNear = ([x0, x1, z0, z1]: number[]): boolean => (
				x1 > minX - reach && x0 < maxX + reach && z1 > minZ - reach && z0 < maxZ + reach
			);

			(handler as VectorAreaHandler | undefined)?.addShopFront(
				roads.filter(road => isNear(roadBoxes.get(road))),
				arcadeRoads.filter(road => isNear(arcadeBoxes.get(road)))
			);
		});
	}

	/** Half-built high-rises, clear of the houses and roads around them */
	private static planConstructionSites(
		handlers: Handler[],
		collection: VectorFeatureCollection,
		x: number,
		y: number,
		zoom: number
	): void {
		const buildings = collection.areas
			.filter(({descriptor}) => descriptor.type === 'building' || descriptor.type === 'buildingPart' ||
				descriptor.type === 'buildingConstruction')
			.flatMap(area => area.rings.map(ring => ring.nodes.map(node => <Point>[node.x, node.y])));
		const roads = collection.polylines
			.filter(p => p.descriptor.type === 'path')
			.map(p => ({
				points: p.nodes.map(node => <Point>[node.x, node.y]),
				halfWidth: (p.descriptor.width || 4) / 2
			}));

		// The buildings being built first: they are mapped where they stand. Each site stays off those before it
		const sites = handlers.filter((h): h is VectorAreaHandler => h instanceof VectorAreaHandler)
			.sort((a, b) => Number(b.isBuildingConstruction()) - Number(a.isBuildingConstruction()));

		for (const handler of sites) {
			buildings.push(...handler.planConstruction(buildings, roads));
		}
	}

	private static async updateFeaturesHeight(
		features: Handler[],
		heightPromise: (positions: Float64Array) => Promise<Float64Array>
	): Promise<void> {
		const paramsList: RequestedHeightParams[] = [];

		for (const feature of features) {
			const params = feature.getRequestedHeightPositions();

			if (params) {
				paramsList.push(params);
			}
		}

		const positionArrays: Float64Array[] = [];
		const offsets: number[] = [];
		let currentOffset: number = 0;

		for (const params of paramsList) {
			currentOffset += params.positions.length / 2;
			offsets.push(currentOffset);
			positionArrays.push(params.positions);
		}

		const mergedPositions = mergeTypedArrays(Float64Array, positionArrays);
		const height = await heightPromise(mergedPositions);
		const parts = this.splitHeightArray(height, offsets);

		for (let i = 0; i < parts.length; i++) {
			paramsList[i].callback(parts[i]);
		}
	}

	private static splitHeightArray(array: Float64Array, offsets: number[]): Float64Array[] {
		const parts: Float64Array[] = [];
		let startIndex: number = 0;

		for (let i = 0; i < offsets.length; i++) {
			const endIndex = offsets[i];

			parts.push(array.slice(startIndex, endIndex));

			startIndex = endIndex;
		}

		return parts;
	}
}
