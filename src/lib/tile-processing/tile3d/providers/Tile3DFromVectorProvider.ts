import Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import vectorReader, {VectorReader} from "~/lib/tile-processing/vector/providers/vectorReader";
import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import Tile3DProjectedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import Tile3DExtrudedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DExtrudedGeometry";
import Tile3DHuggingGeometry from "~/lib/tile-processing/tile3d/features/Tile3DHuggingGeometry";
import VectorArea from "~/lib/tile-processing/vector/features/VectorArea";
import {OMBBResult} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import {FeatureProvider} from "~/lib/tile-processing/types";
import Tile3DLabel from "~/lib/tile-processing/tile3d/features/Tile3DLabel";
import {mergeTypedArrays} from "~/lib/tile-processing/typedArrays";
import MathUtils from "~/lib/math/MathUtils";
import judgeTile, {getChannelLines, isChannel, isDitch, type JudgedTile} from "~/lib/tile-processing/tile3d/judgedLines";
import digTrenches, {type CanalRules, ChannelBarriers, DitchProfiles, isCover} from "~/lib/tile-processing/tile3d/trenches";
import addRivers, {getHeightByRiver, getHeightsByRiver, getRiversNear, type RiverRules} from "~/lib/tile-processing/tile3d/rivers";
import moveOntoDecks from "~/lib/tile-processing/tile3d/moveOntoDecks";
import trimOwnWays from "~/lib/tile-processing/tile3d/trimOwnWays";
import leaveOutRail from "~/lib/tile-processing/tile3d/railAside";
import PartHandler from "~/lib/tile-processing/tile3d/handlers/PartHandler";
import {getGroundChoices} from "~/lib/tile-processing/tile3d/groundMaterials";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import getMapmoor from "~/lib/mapmoor";
import type {Coast, Earthworks, StreamBedRules, Strip} from "../../../../../mapmoor/earthworks";
import type {FlowLine, RiverSides, ShoreOnTile, WaterFlow, WaterLevels, WaterOnTile} from "../../../../../mapmoor/shore";
import type {HouseLot} from "../../../../../mapmoor/buildings";
import type {RoadSurface, StreetOptions} from "../../../../../mapmoor/roads";
import Tile3DTerrainMaskGeometry from "~/lib/tile-processing/tile3d/features/Tile3DTerrainMaskGeometry";
import VectorNode from "~/lib/tile-processing/vector/features/VectorNode";
import type VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import Vec2 from "~/lib/math/Vec2";
import Vec3 from "~/lib/math/Vec3";
import getMotorwayLanes from "~/lib/tile-processing/tile3d/motorwayLanes";
import isShingle from "~/lib/tile-processing/tile3d/shoreGravel";
import {AlwaysBusy, BuildingNumbers, Colors, HouseSize, SignShape} from "~/lib/tile-processing/tile3d/taiwan/buildingValues";
import {HouseRecipes} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {ScooterColors} from "~/lib/tile-processing/tile3d/taiwan/scooterColors";
import {buildSkeleton} from "~/lib/tile-processing/tile3d/builders/straightSkeleton";

export interface Tile3DProviderParams {
	overpassEndpoint: string;
	heightPromise: (positions: Float64Array) => Promise<Float64Array>;
	/** The same where the land is known finer (`FineLand`), NaN where it is not; only for tiles with such land */
	finePromise?: (positions: Float64Array) => Promise<Float64Array>;
	/** The game's own ground (#1194), known at every place: Mercator meters of the world in, meters up out, null beyond it */
	ownLand?: (x: number, z: number) => number | null;
	/** Cut roads into the slopes they run along (lib/earthworks) */
	hasEarthworks?: boolean;
	/** The woods are planted by the engine (#250): say where, instead of a tree here and there */
	isForestDense?: boolean;
	/** Roads and paths over a bridge get a deck of their own (mapmoor, docs/bridges.md) and are left out of the ground. Null where nothing draws it */
	roadBridges?: BridgeRules;
	footbridges?: FootbridgeRules;
	/** Trees along roads are smaller ones, with their leaves above people's heads (#1301). Without it all trees are alike */
	streetTrees?: StreetTreeRules;
	/** Roads through villages (mapmoor#162); null or left out: all are those of a town */
	villageRoads?: VillageRoadRules | null;
	/** Streams are set into the hill, level from bank to bank (#1508). Null or left out: they lie on the slope */
	streamBeds?: Partial<StreamBedRules> | null;
	/** Walls, fences and hedges keep off the roads beside them (mapmoor#195); null or left out: they stand where the map has them */
	barrierRoom?: Partial<BarrierRoomRules> | null;
	/** What of the newer tags of the map is used (mapmoor#162, `mapTags` of config.json); null for none */
	mapTags?: MapTagRules | null;
	/** `highway=steps` step by step (mapmoor#174); null or left out: a path on the slope */
	stairs?: Partial<StairRules> | null;
	/** The water of canals is level from bank to bank and never rises downstream (mapmoor#214); null or left out: it leans with the land */
	canals?: CanalRules | null;
	/** Rivers on flat land stand lower than their banks (mapmoor#214); null or left out: they lie on the land */
	rivers?: RiverRules | null;
	/** Windows, cages and tanks on the plain blocks of the map (#1330); null or left out for none */
	fittings?: FittingRules | null;
	/** Crossings, temples and parks as the map says (mapmoor#172, #173); left out: by the rules alone */
	mappedPlaces?: MappedPlaces;
	/** What lies on the drains along the streets (mapmoor#196): `drainCovers` of config.json. Its picture has concrete and grates side by side, so there is no street without */
	drainCovers?: StreetOptions['drainCovers'];
	/** Walls that meet at less than this look round. Degrees, 30 when left out */
	smoothNormalsAngle?: number;
	/** What the game wants to know of a tile, and where it builds itself */
	hooks?: TileHooks;
}

import {getSeaCells} from "~/lib/scenery/sea";
import type {MapTagRules} from "~/lib/tile-processing/tile3d/mapTags";
import getLodgings from "~/lib/tile-processing/tile3d/lodgings";
import type {BridgeRules, FootbridgeRules} from "../../../../../mapmoor/bridges";
import type {BarrierRoomRules, StairRules} from "../../../../../mapmoor/roads";
import getArmourOnTile, {getArmourFootprint} from "~/lib/tile-processing/tile3d/armourOnTile";
import {buildRoadWalls, getSettlementOptions, type VillageRoadRules} from "~/lib/tile-processing/tile3d/villageRoads";
import getSolidWalls from "~/lib/tile-processing/tile3d/solidWalls";
import getOccupant from "~/lib/tile-processing/tile3d/occupants";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import toBox from "~/lib/tile-processing/tile3d/toBox";
import hangWalls from "~/lib/tile-processing/tile3d/hangWalls";
import {getAddonRoom} from "~/lib/tile-processing/tile3d/wallAddons";
import {chooseFittings, type FittingRules, isFitted, isWindowPicture, packFittings, Rooms, type TileFittings} from "~/lib/tile-processing/tile3d/fittings";
import {isShutter} from "~/lib/tile-processing/tile3d/wallShutters";
import markMappedTemples from "~/lib/tile-processing/tile3d/mappedTemples";
import type {MappedPlaces} from "~/lib/tile-processing/tile3d/mappedTemples";
import type {Parks} from "../../../../../mapmoor/places";
import type {TileHooks, TileRoad} from "~/lib/tile-processing/tile3d/hooks";
import getCentreLines from "~/lib/tile-processing/tile3d/centreLines";
import getParkingLots from "~/lib/tile-processing/tile3d/parkingLots";
import markStreetTrees, {getDescribedTrees, markTownShrubs, type StreetTreeRules} from "~/lib/tile-processing/tile3d/streetTrees";

type Point = [number, number];

const TileSize = 611.4962158203125;
/** The tiles the heights of the land come in: their scale is that of `getHeightGlobalInterpolated` (`TerrainSystem`) */
const HeightZoom = 12;
/** Ways that are made level on a slope; a footpath goes as the land goes */
const BuiltPaths = ['roadway', 'railway', 'tramway'];
/** Water that comes down the hills in a bed of its own. Ditches and canals are built */
const NaturalWaterways = ['stream', 'river'];
/** Land that grows wild: its banks are uneven. All other areas are built on, wet or tilled */
const WildLand = ['forest', 'grass', 'shrubbery', 'rock', 'sand'];
/** What of the things that stand about grows */
const Plants = ['tree', 'shrubbery', 'flowerPot', 'betelPalm', 'banana', 'acacia', 'giantTaro', 'townShrub', 'rice'];
type WaterOfTile = WaterOnTile & {shore: ShoreOnTile; channels: Pick<FlowLine, 'points' | 'halfWidth'>[]};

/** Rivers and streams of tiles around the ones being built: every one is asked for by up to eight others */
const WaterOfTiles: Map<string, Promise<WaterOfTile>> = new Map();
const MaxWaterOfTiles = 100;
const SidesOfTiles: Map<string, Promise<RiverSides>> = new Map();
/** The eight tiles around one */
const Around = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

/**
 * The walls against the sea (mapmoor#119): 4 m where they face the open sea and 1.3 m elsewhere unless `sizes` says otherwise. `extend`:
 * also on to the head of a narrow mole where the map has none
 */
const SeaWallOptions = {extend: true};

/** Lower ones one climbs over anyway. Meters */
const LowestRoadWall = 0.5;

/** Meters the model of a wire is long; `scaleX` of one says how many of it the wire is (mapmoor's `createPowerlines`) */
const WireLength = 50;

export default class Tile3DFromVectorProvider implements FeatureProvider<Tile3DFeatureCollection> {
	private readonly vectorProvider: VectorReader;
	private readonly params: Tile3DProviderParams;

	public constructor(params: Tile3DProviderParams) {
		this.params = params;
		this.vectorProvider = vectorReader;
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

		if (this.params.hooks?.ownDecks?.isPast && this.params.roadBridges?.own?.length) {
			const at = [this.params.hooks.ownDecks, MathUtils.tile2meters(x, y + 1, zoom), MathUtils.getMercatorScaleFactorForTile(x, y, zoom)] as const;

			vectorTile.polylines = trimOwnWays(vectorTile.polylines, ...at);
			vectorTile.bridges = trimOwnWays(vectorTile.bridges ?? [], ...at);
		}

		const map = getMapmoor();
		const shore = map.getShoreOnTile(vectorTile, !!this.params.rivers);
		const sides = this.params.rivers ? map.getRiverSides({map: vectorTile, scale: MathUtils.getMercatorScaleFactorForTile(x, y, zoom)}) : null;
		// Before anything changes the lines (#686)
		const mapped = {map: vectorTile, size: 40075016.68 / (1 << zoom), scale: MathUtils.getMercatorScaleFactorForTile(x, y, zoom)};
		const roadBridges = this.params.roadBridges ?
			map.getRoadBridges({...mapped, rules: this.params.roadBridges, materialNumbers: MaterialNumbers, markMotorways: true}) : null;
		const footbridges = this.params.footbridges ? map.getFootbridges({...mapped, rules: this.params.footbridges}) : null;
		const bridges = mergeTypedArrays(Float32Array, [roadBridges, footbridges].filter(Boolean).map(({pieces}) => pieces));
		// Where the barriers and shoulders of a freeway go is worked out with the tiles around (#1440)
		const motorways = this.params.roadBridges?.motorways ?
			map.getMotorways({...mapped, isRaised: line => roadBridges.isRaised(line)}).pieces : null;
		const toGround = (lines: VectorPolyline[]): VectorPolyline[] => {
			const low = footbridges ? lines.filter(line => !footbridges.isRaised(line)) : lines;

			return roadBridges ? roadBridges.toGround(low) : low;
		};

		const {lat, lon} = MathUtils.tile2degrees(x + 0.5, y + 0.5, zoom);
		const isTaiwan = map.isInTaiwan(lat, lon);
		// The current goes by the lines as mapped, as the tiles around do
		const waterways = vectorTile.polylines.filter(({descriptor}) => descriptor.type === 'waterway');
		const ownChannels = isTaiwan && this.params.canals ? getChannelLines(waterways, mapped.scale) : [];

		let judged: JudgedTile = null;

		if (isTaiwan) {
			judged = await judgeTile(vectorTile, this.vectorProvider, x, y, zoom,
				(tile, tx, ty) => Tile3DFromVectorProvider.transformVectorFeaturesToWorldSpace(tile, tx, ty, zoom), this.params.heightPromise,
				this.params.villageRoads && {
					...getSettlementOptions(this.params.villageRoads, MathUtils.tile2meters(x, y + 1, zoom)),
					landUses: vectorTile.landUses
				});
			vectorTile.polylines = judged.polylines;
			vectorTile.areas = vectorTile.areas.concat(judged.quays);
		}

		vectorTile.areas = vectorTile.areas.filter(area => !footbridges?.isOutline(area) && !roadBridges?.isOutline(area));
		vectorTile.areas = <VectorArea[]>map.layQuays({
			// The top of a breakwater is the same concrete as the quay behind its wall, unless a tag says otherwise (mapmoor#87)
			breakwater: 'quay',
			// and a material of its own, `BreakwaterConcrete` (#1334)
			keepBreakwaters: true,
			// No wedges of bare ground between the quay and the road behind it (mapmoor#152)
			rules: judged?.rules,
			map: {...vectorTile, polylines: toGround(vectorTile.polylines)}, scale: MathUtils.getMercatorScaleFactorForTile(x, y, zoom)
		});

		const {isForestDense, hooks = {}} = this.params;
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
		// As the map has it, with the viaducts: no tree stands where one goes over
		const woods = {...vectorTile};

		if (roadBridges) {
			// Benches and statues of the bridge would stand on the water
			vectorTile.nodes = vectorTile.nodes.filter(node => !(roadBridges.isBelow(node) && map.isInWater(node, vectorTile.areas)));
		}

		if (footbridges) {
			vectorTile.polylines = vectorTile.polylines.filter(line => !footbridges.isRaised(line));
		}

		// With the roads up on bridges: nothing is built or planted below them, and cars drive there
		let whole = vectorTile.polylines;
		let extruded = vectorTile.areas;
		let mappedLots: HouseLot[] = [];
		let roadSurface: RoadSurface = null;
		let parks: Parks | null = null;
		const mappedPlaces = this.params.mappedPlaces;
		// Said to the road surface and to the lanes alike, so that cars stop at the painted stop lines
		const crossings = mappedPlaces?.crossings ? {mappedCrossings: mappedPlaces.crossings} : {};

		if (isTaiwan) {
			if (mappedPlaces?.temples) {
				vectorTile.areas = await markMappedTemples(vectorTile, this.vectorProvider, x, y, zoom,
					(tile, tx, ty) => Tile3DFromVectorProvider.transformVectorFeaturesToWorldSpace(tile, tx, ty, zoom), mappedPlaces.temples);
			}

			// Before anything reads the outlines. What is in the areas and not drawn still counts as a building for the town around it
			const {areas, polylines, drawnAreas, lots} = map.planTown({map: vectorTile, x, y, scale, houseSize: HouseSize, alwaysBusy: AlwaysBusy, offRoads: true});

			whole = <VectorPolyline[]>polylines;
			Object.assign(vectorTile, {areas, polylines: toGround(whole)});

			// Painted only: houses, woods and what stands beside still keep off it (`whole`, `woods`)
			if (hooks.isReplacedRail) {
				const corner = MathUtils.tile2meters(x, y + 1, zoom);

				vectorTile.polylines = leaveOutRail(vectorTile.polylines, (ax, az, bx, bz) =>
					hooks.isReplacedRail(ax + corner.x, az + corner.y, bx + corner.x, bz + corner.y));
			}
			extruded = <VectorArea[]>drawnAreas;
			mappedLots = lots;
			roadSurface = map.createRoadSurface({map: vectorTile, scale, materialNumbers: MaterialNumbers, ...crossings});
			vectorTile.polylines = vectorTile.polylines.filter(line => !roadSurface.isViaduct(line));
			// With the houses and roads as they will be drawn
			parks = mappedPlaces?.parks ? map.createParks({map: vectorTile, x, y, scale, rules: mappedPlaces.parks}) : null;
			// Before the wires are strung, so that they follow the poles
			map.movePolesOffRoads({map: vectorTile, space: map.createMapRoadSpace({map: {...vectorTile, polylines: whole}, scale}), scale});
		} else {
			vectorTile.polylines = toGround(whole);
		}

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

		// Nor any whose walls stand where the game runs something through (#1163)
		if (hooks.isCrossed) {
			const offset = MathUtils.tile2meters(x, y + 1, zoom);

			extruded = extruded.filter(({descriptor, rings}) => !(
				(descriptor.type === 'building' || descriptor.type === 'buildingPart') &&
				hooks.isCrossed(rings[0].nodes.map(node => [node.x + offset.x, node.y + offset.y]))
			));
		}

		const coarse = this.params.hasEarthworks ? await this.getLand(x, y, zoom) : null;
		const land = coarse && await this.getFineLand(coarse, x, y, zoom) || coarse;
		const coast = land && isTaiwan ? await this.getCoast(vectorTile, shore, land, x, y, zoom, sides) : null;
		// There is one for a river alone, and that has no quays, no walls against the sea and no surf
		const sea = coast?.hasSea ? coast : null;
		const earthworks = land ? await this.getEarthworks(vectorTile, coast, land, coarse, x, y, zoom, {areas: extruded, lots: mappedLots}) : null;
		const heightPromise = earthworks ? this.getHeightsOn(earthworks, x, y, zoom) : this.params.heightPromise;
		const flow = await this.getWaterFlow({...vectorTile, polylines: waterways}, x, y, zoom, this.params.streamBeds ? getHeightsByRiver(coast, heightPromise, scale) : null);

		if (sea) {
			// Shingle where the map says nothing between a road and the sea (#780)
			extruded = extruded.concat(judged.getShingle(vectorTile, isShingle(sea, scale)));
		}

		if (isForestDense) {
			extruded = extruded.filter(({descriptor}) => descriptor.type !== 'forest');
		}

		// Hotels and guest houses are no shops (mapmoor#162)
		const lodgings = this.params.mapTags?.lodgings ? await getLodgings(this.vectorProvider, x, y, zoom) : null;

		map.setSkeletonBuilder(buildSkeleton);

		const groundSettings = {materialNumbers: MaterialNumbers, choices: getGroundChoices()};
		const drawn = {...vectorTile, areas: extruded};
		const middle = MathUtils.tile2degrees(x + 0.5, y + 0.5, zoom);
		const {houseLevels, mostUpperFloors} = hooks.getHouseLevels?.(middle.lat, middle.lon) ?? {};
		const channels = vectorTile.polylines.filter(isChannel);
		const levels = coarse && channels.length > 0 && ownChannels.length > 0 ? await this.getWaterLevels(ownChannels, x, y, zoom) : null;
		// A low wall between a road and the channel beside it, open where a way goes over (mapmoor#171)
		const barriers = map.createRoadBarriers({drops: channels, map: vectorTile, covers: vectorTile.polylines.filter(isCover), scale, rules: ChannelBarriers, edges: coast?.hasRivers ? map.getRiverEdges({coast, scale}) : []});
		const ownBarriers = new Set(<VectorPolyline[]>barriers.lines);
		const isLowBridge = (line: unknown): boolean => !roadBridges?.isRaised(<VectorPolyline>line) && !footbridges?.isRaised(<VectorPolyline>line);
		const objects = map.createMapObjects({
			map: {...vectorTile, polylines: vectorTile.polylines.concat(<VectorPolyline[]>barriers.lines)}, scale, ground: groundSettings, hasRoadSurface: roadSurface !== null, hasSeaWalls: true,
			// Their asphalt is kept better, see `getRoad` (#1443)
			markMotorways: true,
			// Garden walls, fences and hedges are open where a way goes through (mapmoor#156). A short bridge lies on the ground here
			openBarriers: {isLowBridge},
			// and before that go aside where they would stand on a road or at its very edge (mapmoor#195). What guards a channel stays at its rim
			clearBarriers: !!this.params.barrierRoom && {
				...this.params.barrierRoom, isLowBridge, roadCorners: roadSurface?.shape.corners ?? [], isMovable: line => !ownBarriers.has(<VectorPolyline>line)
			}
		});
		// No town everywhere: what stands along a road goes by that (mapmoor#162)
		const roadside = {settlement: judged?.settlement ?? null, village: this.params.villageRoads?.village};
		const handlers: Handler[] = [
			new PartHandler(objects.points),
			new PartHandler(objects.lines),
			new PartHandler(map.createAreas({
				// The grass of the parks lies under all the map draws
				map: vectorTile, drawnAreas: parks ? extruded.concat(<VectorArea[]>parks.ground) : extruded, scale, ground: groundSettings, isTaiwan, lodgings,
				buildings: {
					materialNumbers: BuildingNumbers, colors: Colors, houseWidth: HouseSize.width, signShape: SignShape,
					smoothNormalsAngle: this.params.smoothNormalsAngle, flagBuilding: hooks.flagBuilding, houseLevels,
					// On a slope the ground floor is level with the ground towards the road (mapmoor#69)
					floorToRoad: true,
					// and the ground under the house is cut level with it (mapmoor#120)
					isGroundCut: earthworks !== null
				}
			})),
			new PartHandler(map.createPowerlines({map: drawn, scale, ...roadside})),
			// How much of a town a bank is goes by the buildings that are drawn
			new PartHandler(map.createShoreGround({
				map: {...drawn, polylines: drawn.polylines.filter(line => !isDitch(line))}, flow, scale, materialNumbers: ShoreNumbers,
				// A brook of two meters is no string of puddles (#1508)
				exactBrooks: !!this.params.streamBeds,
				// The sea ends at the walls of its quays: no bank of a river on their concrete (mapmoor#152)
				coast
			})),
			// Open concrete ditches (mapmoor#43)
			new PartHandler(map.createDitches({lines: drawn.polylines.filter(isDitch), flow, scale, materialNumbers: ShoreNumbers}))
		];

		if (roadSurface) {
			handlers.push(
				new PartHandler(roadSurface),
				new PartHandler(map.createHouses({
					map: {...vectorTile, polylines: whole}, x, y, scale, ground: groundSettings, size: HouseSize, floors: HouseRecipes.map(({floors}) => floors.length), signs: SignShape.count, lots: mappedLots, mostUpperFloors, lodgings,
					floorToRoad: true,
					// and the ground under the house is cut level with it (mapmoor#120)
					isGroundCut: earthworks !== null
				})),
				new PartHandler(map.createStreet({
					map: vectorTile, x, y, scale, ground: groundSettings, scooterColors: ScooterColors.length, houseWidth: HouseSize.width, lots: mappedLots, roadSurface, shore, ...roadside,
					drainCovers: this.params.drainCovers ?? true,
					mappedSidewalks: this.params.mapTags?.sidewalks ?? false,
					// no scooter and no pole on the face cut behind a house (mapmoor#120)
					isFace: earthworks && ((px: number, pz: number): boolean => earthworks.isFace(px, pz)),
					...(parks && {parks})
				})),
				...(parks ? [new PartHandler(parks.things)] : []),
				// no boulders between upright walls
				new PartHandler(map.createBanks({map: {...vectorTile, polylines: vectorTile.polylines.filter(line => !isChannel(line))}, scale}))
			);
		}

		handlers.push(new PartHandler(map.createJunctions({junctions: objects.junctions, ground: groundSettings})));
		Tile3DFromVectorProvider.updateFeaturesMercatorScale(handlers, x, y, zoom);
		await Tile3DFromVectorProvider.updateFeaturesHeight(handlers, heightPromise);

		const collection = map.useEarthworks(earthworks, () => Tile3DFromVectorProvider.getCollectionFromHandlers(x, y, zoom, handlers));

		let isClearOfRoads: (at: [number, number]) => boolean;
		let armour: Awaited<ReturnType<typeof getArmourOnTile>> = [];

		if (roadSurface) {
			// Again with what is paved beside the roads: corners of junctions and the middle of divided roads
			const space = map.createMapRoadSpace({map: {...vectorTile, polylines: whole}, scale, fills: roadSurface.shape.fills});
			const described = getDescribedTrees(collection.instances, vectorTile.nodes);

			collection.instances = await map.keepOffRoads({things: collection.instances, space, scale, getHeights: heightPromise});

			if (this.params.streetTrees) {
				const places = {
					map: vectorTile, space, scale, getHeights: heightPromise, rules: this.params.streetTrees,
					isParkland: parks && ((px: number, pz: number): boolean => parks.isInside(px, pz))
				};

				await markStreetTrees(collection.instances, described, places);
				markTownShrubs(collection.instances, places);
			}

			isClearOfRoads = ([px, pz]): boolean => space.gap(px / scale, pz / scale) > 0.3;
		}

		// inland there are none: nothing is asked of the tiles around
		const seaWalls = (sea || shore.seaWalls) && map.createSeaWalls({
			map: vectorTile, own: shore, around: await this.getShoreAround(x, y, zoom), coast: sea, scale, materialNumbers: MaterialNumbers, ...SeaWallOptions
		});

		if (seaWalls) {
			collection.hugging.push(toBox(hangWalls(seaWalls.walls)));
			collection.seaWalls = await getSolidWalls(seaWalls.faces, scale, heightPromise);
		}

		const heightScale = MathUtils.getMercatorScaleFactorForTile(x >> zoom - HeightZoom, y >> zoom - HeightZoom, HeightZoom);

		if (this.params.stairs) {
			// The path under them stays, for the distance
			const {steps, stands} = await map.createStairs({
				map: {polylines: vectorTile.polylines, areas: extruded}, scale, ground: groundSettings, getHeights: heightPromise,
				heightScale,
				lots: mappedLots, houseSize: HouseSize, rules: this.params.stairs
			});

			if (steps) {
				collection.hugging.push(toBox(steps));
				collection.stairs = stands;
			}
		}

		// Nobody goes through those (`solidWalls.ts`)
		const solid = barriers.faces.length > 0 ? await getSolidWalls(barriers.faces, scale, heightPromise, 0) : null;

		if (solid) {
			collection.seaWalls = collection.seaWalls ? mergeTypedArrays(Float32Array, [collection.seaWalls, solid]) : solid;
		}

		// The hill beside a road through a village is held by a wall, with grass on top (mapmoor#162)
		const isMoved = ({descriptor: {type, isSeaWall}}: VectorPolyline): boolean => (type === 'wall' || type === 'fence') && !isSeaWall;
		const standing = !objects.barrierRoom ? vectorTile :
			{...vectorTile, polylines: vectorTile.polylines.filter(line => !isMoved(line)).concat(<VectorPolyline[]>objects.barrierRoom.barriers)};
		const roadWalls = judged?.settlement ? await buildRoadWalls(
			this.params.villageRoads, standing, judged.settlement, scale, heightPromise, collection.instances.filter(({instanceType}) => !Plants.includes(instanceType) && !/^(wire|house|shopSign)/.test(instanceType))
		) : null;

		if (roadWalls) {
			const faces = await getSolidWalls(roadWalls.faces, scale, heightPromise, LowestRoadWall);
			// What one stands on and walks into is as high as the ground is drawn: high up in the hills the two scales are half a meter apart
			const toDrawn = (heights: Float32Array, isHeight: (i: number) => boolean): Float32Array =>
				heights.map((value, i) => isHeight(i) ? value * heightScale / scale : value);

			collection.hugging.push(toBox(hangWalls(roadWalls.walls)));
			collection.seaWalls = mergeTypedArrays(Float32Array, [collection.seaWalls, faces && toDrawn(faces, i => i % 6 > 3)].filter(Boolean));
			collection.ledges = toDrawn(roadWalls.ledges, i => i % 3 === 1);
			collection.instances.push(...<typeof collection.instances>roadWalls.plants);
		}

		if (hooks.isBare) {
			const offset = MathUtils.tile2meters(x, y + 1, zoom);

			collection.instances = collection.instances.filter(({instanceType, x: px, z: pz}) =>
				!Plants.includes(instanceType) || !hooks.isBare(px + offset.x, pz + offset.y));
		}

		if (hooks.isStrungAcross) {
			const offset = MathUtils.tile2meters(x, y + 1, zoom);

			collection.instances = collection.instances.filter(({instanceType, x: px, z: pz, scaleX, rotationY}) => {
				if (instanceType !== 'wire') {
					return true;
				}

				// from its middle half of its length to both ends
				const [dx, dz] = [-Math.cos(rotationY) * scaleX * WireLength / 2, Math.sin(rotationY) * scaleX * WireLength / 2];

				return !hooks.isStrungAcross(px - dx + offset.x, pz - dz + offset.y, px + dx + offset.x, pz + dz + offset.y);
			});
		}

		collection.forestRoom = isForestDense ?
			map.getForestRoom({map: woods, scale: MathUtils.getMercatorScaleFactorForTile(x, y, zoom), laid: collection.projected}) : null;
		collection.forestTypes = collection.forestRoom ? vectorTile.forestTypes ?? null : null;

		if (sea) {
			const roads = vectorTile.polylines.filter(({descriptor}) => descriptor.type === 'path' && descriptor.pathType === 'roadway')
				.map(({nodes}) => nodes.map((n): [number, number] => [n.x, n.y]));
			const walls = map.getQuayWalls({coast, roads, scale, materialNumbers: ShoreNumbers});

			// A ditch lies on the land all the way down
			map.levelSea({
				projected: collection.projected.filter(ground => !map.isDitchGround({ground, materialNumbers: ShoreNumbers})), coast,
				materialNumbers: ShoreNumbers
			});
			// The sea and its quays have heights of their own: a tile of the coast looks the same from everywhere (#948)
			collection.projected.forEach(feature => delete feature.far);
			collection.hugging.push(...(walls ? [toBox(hangWalls(walls))] : []));
			collection.instances.push(...await map.getQuayFittings({coast, getHeights: heightPromise, isClear: isClearOfRoads, scale}));
			// Tetrapods on the side of the sea of breakwaters (#1069)
			armour = await getArmourOnTile(
				shore, await this.getShoreAround(x, y, zoom), coast, heightPromise, isClearOfRoads,
				x, y, TileSize, MathUtils.getMercatorScaleFactorForTile(x, y, zoom)
			);
			collection.instances.push(...armour);
		}

		if (coast?.hasRivers) {
			addRivers(collection, coast, scale);
		}

		// What one sees is what there is: a channel is as deep at its walls as in the middle, so nobody steps in and no car drives on
		const channelWater = channels.length > 0 ? map.createDitchLines(channels, scale) : null;

		collection.water = map.getWaterMap({
			projected: collection.projected,
			isBelowWall: coast || channelWater ?
				((px, pz): boolean => !!coast?.isBelowWall(px, pz) || !!channelWater?.isNear(px, pz, 0.6 * scale)) : null,
			materialNumbers: ShoreNumbers
		});
		// which of that water is the sea, for who snorkels there (#1208)
		collection.sea = collection.water && sea ? getSeaCells((px, pz): number => sea.getSea(px, pz), TileSize) : null;
		// Nobody walks, wades or drives into them
		map.stampArmour(collection.water, armour.map(getArmourFootprint), TileSize);

		if (coast) {
			map.extendSeaToWalls({projected: collection.projected, coast, materialNumbers: ShoreNumbers});
		}

		// After all that asks what lies on the ground: water at the bottom of a trench is no sea and no second river
		digTrenches(
			collection, vectorTile.polylines.filter(isDitch),
			vectorTile.polylines.filter(line => line.descriptor.type === 'waterway' && !isDitch(line)),
			flow, earthworks, MathUtils.getMercatorScaleFactorForTile(x, y, zoom), vectorTile.polylines.filter(isCover),
			// as the land is drawn, with the roads and houses cut into it
			levels && {levels, heightScale, getGround: (px, pz): number => (coarse(px, pz) + (earthworks?.getChange(px, pz) ?? 0)) / scale}
		);
		// mapmoor keeps the clumps of weeds clear of roads and areas only (its docs/placement.md). The ditches are still lines here
		const occupied = map.createOccupied({
			scale: MathUtils.getMercatorScaleFactorForTile(x, y, zoom),
			pieces: collection.projected.map(({positionBuffer, textureIdBuffer}) => ({position: positionBuffer, pictures: textureIdBuffer})),
			getOccupant: ({pictures}, i) => getOccupant(pictures[i]),
			sources: [map.createDitchLines(vectorTile.polylines.filter(isDitch), MathUtils.getMercatorScaleFactorForTile(x, y, zoom))]
		});

		collection.instances = map.clearWeedClumps(collection.instances, (px, pz, reach) => occupied.mayStand('weedClump', px, pz, reach));

		const driven = hooks.ownDecks ? moveOntoDecks(whole, hooks.ownDecks, MathUtils.tile2meters(x, y + 1, zoom), scale) : whole;
		const carriageways = Tile3DFromVectorProvider.getRoads(driven, x, y, zoom, line => !!roadBridges?.isRaised(line));

		collection.roads = hooks.packRoads?.(carriageways);
		// The rules of its lanes are those of Taiwan, as the paint is
		if (isTaiwan && hooks.packLanes) {
			const motorways = await getMotorwayLanes(
				driven, this.vectorProvider, x, y, zoom, (tile, tx, ty) => Tile3DFromVectorProvider.transformVectorFeaturesToWorldSpace(tile, tx, ty, zoom)
			);

			collection.lanes = hooks.packLanes(() => map.createLaneGraph({map: {...vectorTile, polylines: driven}, scale, motorways, ...crossings}), carriageways, scale);
		} else {
			collection.lanes = null;
		}

		if (isTaiwan && hooks.packParking) {
			const parking = await this.vectorProvider.getFeaturesOfTypes(x, y, zoom, ['parking']);

			Tile3DFromVectorProvider.transformVectorFeaturesToWorldSpace(parking, x, y, zoom);
			collection.parking = hooks.packParking(getParkingLots(parking, vectorTile.areas, collection.instances), carriageways, scale);
		}

		collection.earthworks = earthworks?.getBuffers();

		if (isTaiwan && this.params.fittings) {
			const others = vectorTile.areas.filter(area => !extruded.includes(area));

			// The page gets arrays of its own: those of the land are still asked when the tile is gone
			if (collection.earthworks) {
				collection.earthworks = Object.fromEntries(Object.entries(collection.earthworks).map(([name, value]) => (
					[name, ArrayBuffer.isView(value) ? (value as Float32Array).slice() : value]
				))) as typeof collection.earthworks;
			}

			collection.getFittings = (): Promise<TileFittings> => this.getFittings(collection, others, heightPromise, this.params.fittings);
		}

		collection.centreLines = getCentreLines(collection.projected);
		collection.bridges = bridges;
		collection.motorways = motorways;

		return collection;
	}

	/** What hangs on the buildings of the map and stands on their roofs (#1330). `others`: areas that are not drawn, like those of the townhouses */
	private async getFittings(
		{x, y, zoom, extruded, instances}: Tile3DFeatureCollection, others: VectorArea[],
		getHeights: Tile3DProviderParams['heightPromise'], rules: FittingRules
	): Promise<TileFittings> {
		const [northWest, southEast] = [MathUtils.tile2degrees(x, y, zoom), MathUtils.tile2degrees(x + 1, y + 1, zoom)];

		if (!isFitted(rules, {south: southEast.lat, north: northWest.lat, west: northWest.lon, east: southEast.lon})) {
			return null;
		}

		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
		const {boardBottom, boardTop} = SignShape;
		const corner = MathUtils.tile2meters(x, y + 1, zoom);
		const origin = [corner.x, corner.y] as const;
		const buildings = extruded.map(({idBuffer, isFlagged}) => ({id: [idBuffer[0], idBuffer[1]] as const, isHome: !isFlagged}));
		const places = await getMapmoor().findWallPlaces({
			pieces: extruded, scale, isWindow: isWindowPicture, getHeights, highest: rules.highest, rooms: Rooms,
			...getAddonRoom(buildings, rules, origin), ...(rules.shutters && {isShutter}),
			outlines: others.filter(({descriptor}) => descriptor.type === 'building')
				.map(({rings}) => rings[0].nodes.map((node): [number, number] => [node.x, node.y])),
			signs: instances.filter(({instanceType}) => instanceType.startsWith('shopSign')).map(sign => ({
				x: sign.x, y: sign.y + boardBottom * sign.scale, z: sign.z,
				width: HouseSize.width * sign.scale / scale, height: (boardTop - boardBottom) * sign.scale / scale
			}))
		});
		const isNear = ({x: px, z: pz}: {x: number; z: number}): boolean => {
			const {lat, lon} = MathUtils.meters2degrees(px + origin[0], pz + origin[1]);

			return isFitted(rules, {south: lat, north: lat, west: lon, east: lon});
		};

		return packFittings(chooseFittings(places, buildings, rules, scale, origin).filter(fitting => !rules.where || isNear(fitting)));
	}

	/** Height of the untouched land, in Mercator meters */
	private async getLand(x: number, y: number, zoom: number): Promise<(px: number, pz: number) => number> {
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
		const land = await getMapmoor().loadLandHeights(this.params.heightPromise);

		return (px, pz) => land.getAt(px, pz) * scale;
	}

	/** The same land with what is known finer; null where nothing is */
	private async getFineLand(
		coarse: (px: number, pz: number) => number, x: number, y: number, zoom: number
	): Promise<(px: number, pz: number) => number> {
		const fine = this.params.finePromise ? await getMapmoor().loadFineLand(this.params.finePromise) : null;
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);

		const {ownLand} = this.params;
		const offset = MathUtils.tile2meters(x, y + 1, zoom);

		return (fine || ownLand) && ((px, pz): number => {
			const height = ownLand?.(px + offset.x, pz + offset.y) ?? fine?.getAt(px, pz) ?? null;

			return height === null ? coarse(px, pz) : height * scale;
		});
	}

	/** Where the land meets the sea; null where it does not */
	private async getCoast(
		collection: VectorFeatureCollection, shore: ShoreOnTile, getNatural: (px: number, pz: number) => number, x: number, y: number, zoom: number,
		sides: RiverSides | null
	): Promise<Coast> {
		if (shore.water.length + shore.basins.length + shore.ports.length + (shore.rivers?.length ?? 0) === 0) {
			return null;
		}

		const around = await this.getShoreAround(x, y, zoom), scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
		const rivers = sides && getRiversNear([shore, ...around], TileSize) ? await getMapmoor().createRivers({
			own: shore, around, getHeights: this.params.heightPromise, scale, rules: this.params.rivers,
			sides: [{sides, x: 0, z: 0}, ...await Promise.all(Around.map(async ([dx, dy]) => (
				{sides: await this.getSidesOfTile(x + dx, y + dy, zoom), x: -dy * TileSize, z: dx * TileSize}
			)))]
		}) : null;

		return getMapmoor().createTileCoast({map: collection, own: shore, around, getNatural, scale, rivers});
	}

	/** Ways and houses of a tile: where a river runs beside one its bank is a wall, and both tiles at the edge between them have to know */
	private getSidesOfTile(x: number, y: number, zoom: number): Promise<RiverSides> {
		const key = `${zoom}/${x}/${y}`;
		let sides = SidesOfTiles.get(key);

		if (!sides) {
			sides = this.vectorProvider.getFeaturesOfTypes(x, y, zoom, ['path', 'building']).then(collection => {
				Tile3DFromVectorProvider.transformVectorFeaturesToWorldSpace(collection, x, y, zoom);

				return getMapmoor().getRiverSides({map: collection, scale: MathUtils.getMercatorScaleFactorForTile(x, y, zoom)});
			}).catch(() => {
				SidesOfTiles.delete(key);

				return {ways: [], houses: []};
			});
			SidesOfTiles.set(key, sides);

			if (SidesOfTiles.size > MaxWaterOfTiles) {
				SidesOfTiles.delete(SidesOfTiles.keys().next().value);
			}
		}

		return sides;
	}

	/** The shore of the eight tiles around, moved to where they lie */
	private getShoreAround(x: number, y: number, zoom: number): Promise<ShoreOnTile[]> {
		return Promise.all(Around.map(async ([dx, dy]) =>
			getMapmoor().moveShore((await this.getWaterOfTile(x + dx, y + dy, zoom)).shore, -dy * TileSize, dx * TileSize)
		));
	}

	/** How the roads and the shore change the land; null where it is flat enough. `getCoarse`: the land as it is drawn without them */
	private async getEarthworks(
		collection: VectorFeatureCollection, coast: Coast, getNatural: (px: number, pz: number) => number,
		getCoarse: (px: number, pz: number) => number, x: number, y: number, zoom: number,
		town: {areas: VectorArea[]; lots: HouseLot[]}
	): Promise<Earthworks> {
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);
		const roads = collection.polylines
			.filter(({descriptor}) => descriptor.type === 'path' && BuiltPaths.includes(descriptor.pathType))
			.map(({descriptor, nodes}) => ({
				points: nodes.map((node): [number, number] => [node.x, node.y]),
				halfWidth: (descriptor.width || 6) / 2 * scale * (descriptor.pathType === 'roadway' ? 1 : 2)
			}));
		const offset = MathUtils.tile2meters(x, y + 1, zoom);
		const getBump = getMapmoor().createBumps(offset.x, offset.y, {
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
		const toPoints = (nodes: {x: number; y: number}[]): [number, number][] => nodes.map(node => [node.x, node.y]);
		const streams = collection.polylines.filter(line => NaturalWaterways.includes(line.descriptor.waterwayType) && !isDitch(line) && !isChannel(line));
		const dig = (lines: VectorPolyline[], getBedHeight: (px: number, pz: number) => number): Strip[] => getMapmoor().getStreamBeds(
			lines.map(({descriptor, nodes}) => ({points: toPoints(nodes), halfWidth: descriptor.width / 2 * scale})),
			collection.areas.filter(({descriptor}) => descriptor.type === 'water').map(({rings}) => rings.map(({nodes}) => toPoints(nodes))),
			TileSize, getBedHeight, this.params.streamBeds
		);
		// A river that is lower than its banks already is no slope, and a brook comes down to its water (mapmoor#214)
		const isRiver = ({descriptor}: VectorPolyline): boolean => descriptor.waterwayType === 'river';
		const beds = this.params.streamBeds ? {
			strips: coast?.hasRivers ? [
				...dig(streams.filter(isRiver), getHeightByRiver(coast, getHeight, (px, pz) => coast.getRiver(px, pz) > 0)),
				...dig(streams.filter(line => !isRiver(line)), getHeightByRiver(coast, getHeight))
			] : dig(streams, getHeight),
			roads
		} : null;
		const earthworks = getMapmoor().createEarthworks({
			strips: getMapmoor().getRoadStrips(roads, TileSize, getHeight, coast), getNatural, getBump, coast,
			getDetail: getNatural === getCoarse ? null : (px, pz): number => getNatural(px, pz) - getCoarse(px, pz),
			// Level ground under the houses of a slope, as high as the street before them; streets and paths stay (mapmoor#120)
			houses: {
				pads: getMapmoor().getBuildingPads({areas: town.areas, polylines: collection.polylines, scale, lots: town.lots, houseSize: HouseSize}),
				kept: getMapmoor().getKeptGround({polylines: collection.polylines, scale})
			},
			beds
		});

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

	/** getBedHeights: with the streams in their beds, whose steps and pools the white water goes by; null where they have none */
	private getWaterFlow(
		collection: VectorFeatureCollection, x: number, y: number, zoom: number, getBedHeights: Tile3DProviderParams['heightPromise']
	): Promise<WaterFlow> {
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

		return getMapmoor().createWaterFlow({own, loadAround, getHeights: this.params.heightPromise, scale, tellsWidth: getBedHeights !== null, getBedHeights});
	}

	/** The canals of the tiles around belong to it: two tiles find the same height where they meet */
	private async getWaterLevels(own: WaterOfTile['channels'], x: number, y: number, zoom: number): Promise<WaterLevels> {
		const around = await Promise.all(Around.map(async ([dx, dy]) => (await this.getWaterOfTile(x + dx, y + dy, zoom)).channels.map(line => ({
			...line, points: line.points.map(([px, pz]): Point => [px - dy * TileSize, pz + dx * TileSize])
		}))));
		const {depth, waterDepth} = DitchProfiles.channel;

		return getMapmoor().createWaterLevels({
			lines: own.concat(...around), getHeights: this.params.heightPromise, scale: MathUtils.getMercatorScaleFactorForTile(x, y, zoom),
			rules: {drop: depth - waterDepth, ...this.params.canals}
		});
	}

	private getWaterOfTile(x: number, y: number, zoom: number): Promise<WaterOfTile> {
		const key = `${zoom}/${x}/${y}`;
		let water = WaterOfTiles.get(key);

		if (!water) {
			water = this.vectorProvider.getFeaturesOfTypes(x, y, zoom, ['water', 'waterway', 'harbourBasin', 'harbourLand', ...getMapmoor().getBarrierTypes(), ...getMapmoor().getSeaWallTypes()]).then(collection => {
				Tile3DFromVectorProvider.transformVectorFeaturesToWorldSpace(collection, x, y, zoom);

				return {
					...Tile3DFromVectorProvider.getWater(collection, MathUtils.getMercatorScaleFactorForTile(x, y, zoom)),
					shore: getMapmoor().getShoreOnTile(collection, true),
					channels: getChannelLines(collection.polylines, MathUtils.getMercatorScaleFactorForTile(x, y, zoom))
				};
			}).catch(() => {
				// Outside the map, or the server cannot be reached: the river goes by what is on its own tile
				WaterOfTiles.delete(key);

				return {lines: [], areas: [], channels: [], shore: getMapmoor().getShoreOnTile({areas: []})};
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
	private static getRoads(
		polylines: VectorPolyline[], x: number, y: number, zoom: number, isRaised: (line: VectorPolyline) => boolean
	): TileRoad[] {
		const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);

		return polylines
			.filter(({descriptor}) => descriptor.pathType === 'roadway')
			.map(line => ({
				roadClass: line.descriptor.roadClass,
				points: line.nodes.map((node): [number, number] => [node.x, node.y]),
				half: (line.descriptor.width || 6) / 2 * scale,
				oneway: line.descriptor.lanesBackward === 0 || line.descriptor.lanesForward === 0,
				isBridge: isRaised(line),
				material: line.descriptor.pathMaterial
			}));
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

		for (const node of collection.crossings ?? []) {
			this.transformVectorNodeToWorldSpace(<VectorNode><unknown>node, tileSize);
		}

		for (const place of [...collection.worship ?? [], ...collection.parks ?? []]) {
			for (const node of place.type === 'area' ? place.rings.flatMap(({nodes}) => nodes) : [place]) {
				this.transformVectorNodeToWorldSpace(<VectorNode><unknown>node, tileSize);
			}
		}

		for (const barrier of collection.seaBarriers ?? []) {
			for (const {nodes} of barrier.type === 'area' ? barrier.rings : [barrier]) {
				for (const node of nodes) {
					this.transformVectorNodeToWorldSpace(node, tileSize);
				}
			}
		}

		// Read only where they are asked for (`mapTags`)
		for (const {rings} of collection.landUses ?? []) {
			for (const {nodes} of rings) {
				for (const node of nodes) {
					this.transformVectorNodeToWorldSpace(<VectorNode><unknown>node, tileSize);
				}
			}
		}

		for (const {nodes} of collection.retainingWalls ?? []) {
			for (const node of nodes) {
				this.transformVectorNodeToWorldSpace(<VectorNode><unknown>node, tileSize);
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
