import earcut from 'earcut';
import {getRoofPosts, MaxPostHeight} from "~/lib/tile-processing/tile3d/taiwan/roofPosts";
import {getOrchard, suitsGround} from "~/lib/tile-processing/tile3d/taiwan/orchard";
import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import VectorArea, {VectorAreaRing, VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import OSMReference from "~/lib/tile-processing/vector/features/OSMReference";
import Tile3DExtrudedGeometryBuilder, {
	RoofType
} from "~/lib/tile-processing/tile3d/builders/Tile3DExtrudedGeometryBuilder";
import Vec2 from "~/lib/math/Vec2";
import Tile3DRing, {Tile3DRingType} from "~/lib/tile-processing/tile3d/builders/Tile3DRing";
import Tile3DProjectedGeometryBuilder from "~/lib/tile-processing/tile3d/builders/Tile3DProjectedGeometryBuilder";
import Tile3DProjectedGeometry, {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import Tile3DMultipolygon, {OMBBResult} from "~/lib/tile-processing/tile3d/builders/Tile3DMultipolygon";
import Tile3DInstance, {Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import Vec3 from "~/lib/math/Vec3";
import SeededRandom from "~/lib/math/SeededRandom";
import RoadGraph from "~/lib/road-graph/RoadGraph";
import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import {
	getTreeHeightRangeFromTextureId,
	getForestTextureIdFromType,
	getTreeTextureScaling
} from "~/lib/tile-processing/tile3d/utils";
import {ExtrudedTextures, PavementSize, ProjectedTextures, SlabSize} from "~/lib/tile-processing/tile3d/textures";
import {chooseGround} from "~/lib/tile-processing/tile3d/groundMaterials";
import VectorNode from "~/lib/tile-processing/vector/features/VectorNode";
import type {TileHooks} from "~/lib/tile-processing/tile3d/hooks";
import * as Simplify from "simplify-js";
import {planSite, Site, SitePoint, SiteRoad} from "~/lib/tile-processing/tile3d/taiwan/constructionSite";
import getTaiwanBuildingStyle, {IronRoof} from "~/lib/tile-processing/tile3d/taiwan/buildingStyle";
import MathUtils from "~/lib/math/MathUtils";
import {SurfaceBuilderOrientation} from "~/lib/tile-processing/tile3d/builders/SurfaceBuilder";
import {isSanheyuan} from "~/lib/tile-processing/tile3d/taiwan/sanheyuan";
import {TempleRidgeColor} from "~/lib/tile-processing/tile3d/taiwan/temple";

import getShopFront, {getWallSigns, hasShopFront, hasTallShopFront, Point, WallSign} from "~/lib/tile-processing/tile3d/taiwan/shopFront";
import getArcade, {Arcade, ArcadeRoad, PillarColor, RoomCeilingColor} from "~/lib/tile-processing/tile3d/taiwan/arcade";
import arcadeShutter from "~/lib/tile-processing/tile3d/taiwan/arcadeShutter";

const TileSize = 611.4962158203125;
// Metres
const MinSlopeForFoundation = 0.1;
const FoundationDepth = 1.5;
const MaxBlankFoundation = 2.5;
const FoundationStorey = 3;
// Corrugated sheet turned on its side reads as a rolling shutter
const ShutterTextureSize = 2.4;

/** The ceiling under the upper floors, just below their soffit so the two don't flicker */
const CeilingDrop = 0.02;
const PillarBaseHeight = 0.38;
const ArcadeSoffitColor = 0xAAA397;

/** Areas of land with a ragged edge, and how wide it is in meters. Courts, water and pavements keep their lines */
const FringeWidths: Record<number, number> = Object.fromEntries([
	...[
		ProjectedTextures.ManicuredGrass, ProjectedTextures.Garden, ProjectedTextures.Soil, ProjectedTextures.Grass,
		ProjectedTextures.Rock, ProjectedTextures.Sand, ProjectedTextures.ForestFloor, ProjectedTextures.GenericPitch,
		ProjectedTextures.Farmland0, ProjectedTextures.Farmland1, ProjectedTextures.Farmland2
	].map(id => [id, 5]),
	[ProjectedTextures.Asphalt, 2]
]);

export default class VectorAreaHandler implements Handler {
	private readonly osmReference: OSMReference;
	private descriptor: VectorAreaDescriptor;
	private readonly rings: VectorAreaRing[];
	private mercatorScale: number = 1;
	private terrainMinHeight: number = 0;
	private terrainMaxHeight: number = 0;
	private multipolygon: Tile3DMultipolygon = null;
	private isInTaiwan: boolean = false;
	private instances: Tile3DInstance[] = [];
	private ironRoof: IronRoof | null = null;
	private shopFrontRoads: Point[][] | null = null;
	private arcadeRoads: ArcadeRoad[] = [];
	private isHouse: (x: number, y: number) => boolean;
	private readonly groundHeights: Map<string, number> = new Map();
	private templeRidge: boolean = false;
	private site: Site = null;
	private schoolCorridors: boolean = false;

	/** @param smoothNormalsAngle see `Tile3DProviderParams` */
	public constructor(
		feature: VectorArea,
		private readonly smoothNormalsAngle?: number,
		private readonly flagBuilding?: TileHooks['flagBuilding']
	) {
		this.osmReference = feature.osmReference;
		this.descriptor = feature.descriptor;
		this.rings = feature.rings;

		this.simplify();
	}

	private simplify(): void {
		if (this.descriptor.type === 'roadwayIntersection' || this.descriptor.type === 'building') {
			return;
		}

		const multipolygon = this.getMultipolygon();
		const initialArea = multipolygon.getArea();

		if (initialArea < 5) {
			return;
		}

		for (const ring of this.rings) {
			ring.nodes = VectorAreaHandler.simplifyNodes(ring.nodes);
		}

		this.multipolygon = null;
	}

	public setRoadGraph(graph: RoadGraph): void {

	}

	public setMercatorScale(scale: number): void {
		this.mercatorScale = scale;
	}

	/** Must be called after the mercator scale is set */
	public applyTaiwanStyle(tileOrigin: Vec2): void {
		this.isInTaiwan = true;

		if (this.descriptor.type !== 'building') {
			return;
		}

		const multipolygon = this.getMultipolygon();
		const builder = new Tile3DExtrudedGeometryBuilder(this.osmReference, multipolygon, this.smoothNormalsAngle);
		const corner = this.rings[0].nodes[0];
		const {descriptor, ironRoof, templeRidge, schoolCorridors} = getTaiwanBuildingStyle(this.descriptor, {
			id: this.osmReference.id || 0,
			area: multipolygon.getArea() / (this.mercatorScale ** 2),
			rectangularity: builder.getAreaToOMBBRatio(),
			isCourtyard: this.rings.length === 1 && isSanheyuan(
				this.rings[0].nodes.slice(1).map(n => [n.x / this.mercatorScale, n.y / this.mercatorScale])
			)
		});

		this.descriptor = descriptor;
		this.ironRoof = ironRoof;
		this.templeRidge = templeRidge === true;
		this.schoolCorridors = schoolCorridors === true;
	}

	/** Orchards on farmland leave out the plants which would stand in a house */
	public keepClearOfHouses(isHouse: (x: number, y: number) => boolean): void {
		this.isHouse = isHouse;
	}

	public isFor(area: VectorArea): boolean {
		return this.rings === area.rings;
	}

	/** Gives this house a shutter front towards these roads, if it is that kind of house */
	public addShopFront(roads: Point[][], arcadeRoads: ArcadeRoad[] = []): void {
		this.shopFrontRoads = roads;
		this.arcadeRoads = arcadeRoads;
	}

	/** A half-built high-rise on this construction site, if there is room between these houses and roads (#199) */
	public planConstruction(buildings: SitePoint[][], roads: SiteRoad[]): SitePoint[][] {
		const isFootprint = this.descriptor.type === 'buildingConstruction';

		if (!isFootprint && this.descriptor.type !== 'construction') {
			return [];
		}

		const outer = this.rings.find(ring => ring.type !== VectorAreaRingType.Inner);

		if (!outer) {
			return [];
		}

		const toPoints = (nodes: VectorNode[]): SitePoint[] => nodes.map(n => [n.x, n.y]);
		const outline = toPoints(outer.nodes);
		const poi = this.getMultipolygon().getPoleOfInaccessibility();

		// One tile builds it: the one its middle is in
		if (poi.x < 0 || poi.y < 0 || poi.x >= TileSize || poi.y >= TileSize) {
			return [];
		}

		this.site = planSite({
			outline,
			holes: this.rings.filter(ring => ring.type === VectorAreaRingType.Inner).map(ring => toPoints(ring.nodes)),
			center: [poi.x, poi.y],
			isFootprint,
			buildings,
			roads,
			seed: this.osmReference.id || 0,
			levels: this.descriptor.buildingLevels,
			scale: this.mercatorScale
		});

		return this.site?.taken ?? [];
	}

	public isBuildingConstruction(): boolean {
		return this.descriptor.type === 'buildingConstruction';
	}

	private getMultipolygon(): Tile3DMultipolygon {
		if (this.multipolygon === null) {
			this.multipolygon = new Tile3DMultipolygon();

			for (const ring of this.rings) {
				const type = ring.type === VectorAreaRingType.Inner ? Tile3DRingType.Inner : Tile3DRingType.Outer;
				const nodes = ring.nodes.map(node => new Vec2(node.x, node.y));

				this.multipolygon.addRing(new Tile3DRing(type, nodes));
			}

			if (this.descriptor.ombb) {
				this.multipolygon.setOMBB(this.descriptor.ombb);
			}

			if (this.descriptor.poi) {
				this.multipolygon.setPoleOfInaccessibility(this.descriptor.poi);
			}
		}

		return this.multipolygon;
	}

	public getRequestedHeightPositions(): RequestedHeightParams {
		if (this.descriptor.type === 'farmland' && this.isInTaiwan) {
			const rings = this.rings.slice()
				.sort((a, b) => Number(a.type === VectorAreaRingType.Inner) - Number(b.type === VectorAreaRingType.Inner))
				.map(ring => ring.nodes.map(node => new Vec2(node.x, node.y)));
			const orchard = getOrchard(this.osmReference.id, rings, this.mercatorScale, TileSize, this.isHouse);

			if (!orchard) {
				return null;
			}

			return {
				positions: new Float64Array(orchard.plants.flatMap(p => [p.x, p.y])),
				callback: (heights: Float64Array): void => {
					if (!suitsGround(orchard.type, heights)) {
						return;
					}

					orchard.plants.forEach(({x, y, scale}, i) => {
						const instance = this.createGenericInstance(x, heights[i], y, orchard.type);

						instance.scale *= scale;

						// The rows of a paddy are square to each other: turned any other way the patches leave gaps
						if (orchard.type === 'rice') {
							instance.rotation = Math.floor(instance.rotation / (Math.PI / 2)) * Math.PI / 2;
						}

						this.instances.push(instance);
					});
				}
			};
		}

		if (this.descriptor.type === 'building' || this.descriptor.type === 'buildingPart') {
			const positions: number[] = [];

			for (const ring of this.rings) {
				for (const vertex of ring.nodes) {
					positions.push(vertex.x, vertex.y);
				}
			}

			return {
				positions: new Float64Array(positions),
				callback: (heights: Float64Array): void => {
					let minHeight = Infinity;
					let maxHeight = -Infinity;

					for (let i = 0; i < heights.length; i++) {
						this.groundHeights.set(`${positions[i * 2]},${positions[i * 2 + 1]}`, heights[i]);
						minHeight = Math.min(minHeight, heights[i]);
						maxHeight = Math.max(maxHeight, heights[i]);
					}

					this.terrainMinHeight = minHeight;
					this.terrainMaxHeight = maxHeight;
				}
			};
		}

		if (this.descriptor.type === 'forest') {
			const points2D = this.getMultipolygon().populateWithPoints(
				Math.floor(40 / this.mercatorScale),
				TileSize
			);
			const points3D: Vec3[] = [];
			const positions: number[] = [];

			for (const point of points2D) {
				if (point.x < 0 || point.y < 0 || point.x > TileSize || point.y > TileSize) {
					continue;
				}

				positions.push(point.x, point.y);
				points3D.push(new Vec3(point.x, 0, point.y));
			}

			return {
				positions: new Float64Array(positions),
				callback: (heights: Float64Array): void => {
					for (let i = 0; i < points3D.length; i++) {
						const x = points3D[i].x;
						const y = heights[i];
						const z = points3D[i].z;

						this.instances.push(this.createTree(x, y, z));
					}
				}
			};
		}

		if (this.descriptor.type === 'shrubbery') {
			const points2D = this.getMultipolygon().populateWithPoints(
				Math.floor(80 / this.mercatorScale),
				TileSize
			);
			const points3D: Vec3[] = [];
			const positions: number[] = [];

			for (const point of points2D) {
				if (point.x < 0 || point.y < 0 || point.x > TileSize || point.y > TileSize) {
					continue;
				}

				positions.push(point.x, point.y);
				points3D.push(new Vec3(point.x, 0, point.y));
			}

			return {
				positions: new Float64Array(positions),
				callback: (heights: Float64Array): void => {
					for (let i = 0; i < points3D.length; i++) {
						const x = points3D[i].x;
						const y = heights[i];
						const z = points3D[i].z;

						this.instances.push(this.createShrub(x, y, z));
					}
				}
			};
		}

		if (this.site) {
			const {parts, corners} = this.site;
			// The building stands on its highest corner, the crane and the fence with it
			const positions = corners.flat();

			return {
				positions: new Float64Array(positions),
				callback: (heights: Float64Array): void => {
					const ground = Math.max(...heights) * this.mercatorScale;

					for (const {type, x, z, dy, rotation, scale} of parts) {
						this.instances.push({type: 'instance', instanceType: type, x, y: ground + dy, z, scale, rotation});
					}
				}
			};
		}

		if (this.descriptor.type === 'construction') {
			const center = this.getMultipolygon().getPoleOfInaccessibility();

			if (center.x < 0 || center.y < 0 || center.x > TileSize || center.y > TileSize) {
				return null;
			}

			let instanceType: Tile3DInstanceType = null;

			if (center.z > 12 * this.mercatorScale) {
				instanceType = 'trackedCrane';
			}

			if (center.z > 32 * this.mercatorScale) {
				instanceType = 'towerCrane';
			}

			if (instanceType) {
				return {
					positions: new Float64Array([center.x, center.y]),
					callback: (heights: Float64Array): void => {
						const instance = this.createGenericInstance(center.x, heights[0], center.y, instanceType);
						this.instances.push(instance);
					}
				};
			}
		}

		return null;
	}

	public getFeatures(): Tile3DFeature[] {
		switch (this.descriptor.type) {
			case 'building':
			case 'buildingPart':
				return this.handleBuilding();
			case 'water': {
				return this.handleGenericSurface({
					textureId: ProjectedTextures.Water,
					isOriented: false,
					zIndex: ZIndexMap.Water
				});
			}
			case 'pitch': {
				const textureIdMap = {
					football: ProjectedTextures.FootballPitch,
					basketball: ProjectedTextures.BasketballPitch,
					tennis: ProjectedTextures.TennisCourt,
					generic: ProjectedTextures.GenericPitch
				};
				const textureId = textureIdMap[this.descriptor.pitchType];

				if (textureId === ProjectedTextures.GenericPitch) {
					return this.handleGenericSurface({
						textureId,
						isOriented: false,
						uvScale: 20,
						zIndex: ZIndexMap.Pitch
					});
				}

				return this.handleGenericSurface({
					textureId,
					isOriented: true,
					stretch: true,
					zIndex: ZIndexMap.Pitch
				});
			}
			case 'manicuredGrass': {
				return this.handleGenericSurface({
					textureId: ProjectedTextures.ManicuredGrass,
					isOriented: false,
					zIndex: ZIndexMap.ManicuredGrass,
					uvScale: 20,
				});
			}
			case 'garden': {
				return this.handleGenericSurface({
					textureId: ProjectedTextures.Garden,
					isOriented: false,
					zIndex: ZIndexMap.Garden,
					uvScale: 16,
				});
			}
			case 'construction': {
				const features: Tile3DFeature[] = this.handleGenericSurface({
					textureId: ProjectedTextures.Soil,
					isOriented: false,
					zIndex: ZIndexMap.Construction,
					uvScale: 25,
				});

				features.push(...this.instances);

				return features;
			}
			case 'buildingConstruction': {
				return [
					...this.handleGenericSurface({
						textureId: ProjectedTextures.Soil,
						isOriented: false,
						zIndex: ZIndexMap.Construction,
						uvScale: 25,
					}),
					...this.instances
				];
			}
			case 'grass': {
				return this.handleGenericSurface({
					textureId: ProjectedTextures.Grass,
					isOriented: false,
					zIndex: ZIndexMap.Grass,
					uvScale: 25,
				});
			}
			case 'rock': {
				return this.handleGenericSurface({
					textureId: ProjectedTextures.Rock,
					isOriented: false,
					zIndex: ZIndexMap.Rock,
					uvScale: 32,
				});
			}
			case 'sand': {
				return this.handleGenericSurface({
					textureId: ProjectedTextures.Sand,
					isOriented: false,
					zIndex: ZIndexMap.Sand,
					uvScale: 12,
				});
			}
			case 'farmland': {
				// this.instances holds the betel palms or bananas, if the plot is an orchard
				const rnd = new SeededRandom(this.osmReference.id);
				const textureCount = 3;
				const texture = Math.floor(rnd.generate() * textureCount);

				return [
					...this.instances,
					...this.handleGenericSurface({
						textureId: ProjectedTextures.Farmland0 + texture,
						isOriented: true,
						stretch: false,
						orientation: SurfaceBuilderOrientation.Across,
						zIndex: ZIndexMap.Farmland,
						uvScale: 50
					})
				];
			}
			case 'asphalt': {
				return this.handleGenericSurface({
					textureId: ProjectedTextures.Asphalt,
					isOriented: false,
					zIndex: ZIndexMap.AsphaltArea,
					uvScale: 20,
					addUsageMask: true,
				});
			}
			case 'roadwayArea': {
				return this.handleGenericSurface({
					textureId: ProjectedTextures.Asphalt,
					isOriented: false,
					zIndex: ZIndexMap.RoadwayArea,
					uvScale: 20,
					addUsageMask: true,
				});
			}
			case 'roadwayIntersection': {
				return this.handleRoadIntersection();
			}
			case 'pavement': {
				return this.handleGenericSurface({
					textureId: ProjectedTextures.Pavement,
					isOriented: false,
					zIndex: ZIndexMap.FootwayArea,
					uvScale: PavementSize * this.mercatorScale,
				});
			}
			case 'quay': {
				return this.handleGenericSurface({
					textureId: ProjectedTextures.Concrete,
					isOriented: false,
					zIndex: ZIndexMap.Quay,
					uvScale: SlabSize * this.mercatorScale,
					addUsageMask: true,
				});
			}
			case 'helipad': {
				return [
					...this.handleGenericSurface({
						textureId: ProjectedTextures.Helipad,
						isOriented: true,
						stretch: true,
						zIndex: ZIndexMap.Helipad
					}),
					...this.handleGenericSurface({
						textureId: ProjectedTextures.Pavement,
						isOriented: false,
						zIndex: ZIndexMap.FootwayArea,
						uvScale: 10,
					})
				];
			}
			case 'forest': {
				return this.instances;
			}
			case 'shrubbery': {
				return [
					...this.instances,
					...this.handleGenericSurface({
						textureId: ProjectedTextures.ForestFloor,
						isOriented: false,
						zIndex: ZIndexMap.ShrubberySoil,
						uvScale: 15,
					})
				];
			}
		}

		return [];
	}

	private handleRoadIntersection(): Tile3DFeature[] {
		const params: Record<
			VectorAreaDescriptor['intersectionMaterial'],
			{textureId: number; scale: number}
		> = {
			asphalt: {textureId: ProjectedTextures.Asphalt, scale: 20},
			concrete: {textureId: ProjectedTextures.ConcreteIntersection, scale: 20},
			cobblestone: {textureId: ProjectedTextures.Cobblestone, scale: 6},
		};

		const {textureId, scale} = params[this.descriptor.intersectionMaterial] ?? params.asphalt;

		return this.handleGenericSurface({
			textureId: textureId,
			isOriented: false,
			zIndex: ZIndexMap.AsphaltArea,
			uvScale: scale,
			addUsageMask: true
		});
	}

	private handleBuilding(): Tile3DFeature[] {
		const multipolygon = this.getMultipolygon();
		const builder = new Tile3DExtrudedGeometryBuilder(this.osmReference, multipolygon, this.smoothNormalsAngle);

		const noDefaultRoof = builder.getAreaToOMBBRatio() < 0.75 || multipolygon.getArea() < 10;
		const roofParams = this.getRoofParams(noDefaultRoof);

		const facadeMinHeight = this.descriptor.buildingFoundation ? this.terrainMaxHeight : this.terrainMinHeight;
		const foundationHeight = this.terrainMaxHeight - this.terrainMinHeight;

		// A canopy stands on posts; where none can stand it is left out, not left hanging (#949)
		const roofPosts = this.descriptor.buildingRoofOnly ? this.getPosts(multipolygon) : null;

		if (roofPosts && !roofPosts.length) {
			return [];
		}

		if (this.ironRoof) {
			this.addIronRoof(builder, facadeMinHeight);
		}

		const {skirt, facadeHeightOverride} = this.ironRoof ? {
			skirt: null,
			facadeHeightOverride: undefined
		} : builder.addRoof({
			terrainHeight: facadeMinHeight,
			type: roofParams.type,
			buildingHeight: this.descriptor.buildingHeight,
			minHeight: this.descriptor.buildingHeight - this.descriptor.buildingRoofHeight,
			height: this.descriptor.buildingRoofHeight,
			direction: this.descriptor.buildingRoofDirection,
			orientation: this.descriptor.buildingRoofOrientation,
			angle: this.descriptor.buildingRoofAngle,
			textureId: roofParams.textureId,
			color: roofParams.color,
			scaleX: roofParams.scaleX,
			scaleY: roofParams.scaleY,
			isStretched: roofParams.isStretched,
			flip: false
		});

		const facadeParams = this.getFacadeParams();

		const wallHeight = facadeHeightOverride ?? (this.descriptor.buildingHeight - this.descriptor.buildingRoofHeight);
		const isTown = this.shopFrontRoads && !this.templeRidge;
		const isTall = isTown && hasTallShopFront(this.descriptor);
		const isLow = isTown && hasShopFront(this.descriptor);
		// Not under a roof which has walls of its own along the outline
		const arcade = (isLow || isTall) && !skirt ? this.getArcade(facadeMinHeight, facadeMinHeight + wallHeight) : null;
		const room = arcade && [arcade.room.concat([arcade.room[0]]).map(([x, z]) => new Vec2(x, z))];
		const walls = {
			terrainHeight: facadeMinHeight,
			windowWidth: facadeParams.windowWidth,
			color: facadeParams.color,
			textureIdWall: facadeParams.textureIdWall,
			textureIdWindow: facadeParams.textureIdWindow,
			windowSeed: this.osmReference.id
		};

		if (arcade) {
			const storey = arcade.ceiling - facadeMinHeight;

			builder.addWalls({...walls, levels: 1, minHeight: 0, height: storey, skirt: null, rings: room});
			builder.addWalls({
				...walls, levels: this.descriptor.buildingLevels - 1, minHeight: storey, height: wallHeight, skirt: null
			});
			this.addArcade(builder, arcade);
		} else {
			builder.addWalls({
				...walls,
				levels: this.descriptor.buildingLevels,
				minHeight: this.descriptor.buildingMinHeight,
				height: wallHeight,
				skirt: skirt
			});
		}

		if (roofPosts) {
			const bottom = this.terrainMinHeight - FoundationDepth;

			builder.addWalls({
				terrainHeight: bottom,
				levels: 1,
				windowWidth: facadeParams.windowWidth,
				minHeight: 0,
				height: facadeMinHeight + wallHeight - bottom,
				skirt: null,
				color: facadeParams.color,
				textureIdWall: facadeParams.textureIdWall,
				textureIdWindow: facadeParams.textureIdWall,
				windowSeed: this.osmReference.id,
				rings: roofPosts
			});
		}

		// A tall block without an arcade keeps its plain ground floor
		const signs: WallSign[] = [...arcade?.signs ?? []];

		if (isLow || arcade) {
			this.addShutters(signs, builder, facadeMinHeight, facadeMinHeight + wallHeight, arcade);
		}

		// On a slope the walls go on down into the ground: the drawn ground can be a bit lower than
		// the heights sampled at the corners, which shows as a gap under the building
		if (this.descriptor.buildingMinHeight === 0 && foundationHeight > MinSlopeForFoundation) {
			const bottom = this.terrainMinHeight - FoundationDepth;

			// Where the low side stands this high out of the ground, the house gets more floors of
			// windows downwards instead of one tall blank wall
			const drop = facadeMinHeight - this.terrainMinHeight;
			const floors = drop > MaxBlankFoundation ? Math.ceil(drop / FoundationStorey) : 0;
			const windowsBottom = facadeMinHeight - floors * FoundationStorey;
			const addPart = (from: number, to: number, levels: number, textureIdWindow: number): void => {
				builder.addWalls({
					terrainHeight: from,
					levels,
					windowWidth: facadeParams.windowWidth,
					minHeight: 0,
					height: to - from,
					skirt: null,
					color: facadeParams.color,
					textureIdWall: facadeParams.textureIdWall,
					textureIdWindow,
					windowSeed: this.osmReference.id,
					// Under an arcade it would close the front again
					rings: room ?? undefined
				});
			};

			if (floors > 0) {
				addPart(windowsBottom, facadeMinHeight, floors, facadeParams.textureIdWindow);
			}

			if (windowsBottom > bottom) {
				addPart(bottom, windowsBottom, (windowsBottom - bottom) / 4, facadeParams.textureIdWall);
			}
		}

		if (this.templeRidge) {
			builder.addSwallowtailRidge({
				height: facadeMinHeight + this.descriptor.buildingHeight,
				unit: this.mercatorScale,
				color: TempleRidgeColor
			});
			builder.addTempleFront({
				bottom: facadeMinHeight,
				ground: this.terrainMinHeight,
				wallHeight: this.descriptor.buildingHeight - this.descriptor.buildingRoofHeight,
				unit: this.mercatorScale
			});
		}

		if (this.schoolCorridors) {
			builder.addSchoolCorridors({
				bottom: facadeMinHeight,
				ground: this.terrainMinHeight,
				height: this.descriptor.buildingHeight,
				levels: this.descriptor.buildingLevels,
				unit: this.mercatorScale
			});
		}

		const geometry = builder.getGeometry();
		geometry.isFlagged = this.flagBuilding?.(this.descriptor.buildingKind);

		const features: Tile3DFeature[] = [
			geometry,
			builder.getTerrainMaskGeometry()
		];

		for (const {x, y, z, rotation, scale, sign} of signs) {
			features.push(<Tile3DInstance>{
				type: 'instance',
				instanceType: `shopSign${sign}`,
				x,
				y: y * this.mercatorScale,
				z,
				scale: scale * this.mercatorScale,
				rotation
			});
		}

		// No names over buildings (#187): OpenStreetMap names show brands. The label still keeps named buildings from being replaced

		return features;
	}

	/** Posts of a roof with no walls; null for one so high that it is not a canopy */
	private getPosts(multipolygon: Tile3DMultipolygon): Vec2[][] | null {
		if (this.descriptor.buildingHeight - this.descriptor.buildingRoofHeight > MaxPostHeight) {
			return null;
		}

		const roads = (this.shopFrontRoads ?? []).map(points => ({points, halfWidth: 2}));

		return multipolygon.rings.slice(0, 1).flatMap(ring => getRoofPosts(
			ring.nodes.map(node => <Point>[node.x, node.y]),
			[...roads, ...this.arcadeRoads],
			this.mercatorScale
		)).map(post => post.map(([x, z]) => new Vec2(x, z)));
	}

	private getArcade(floor: number, wallTop: number): Arcade | null {
		const rings = this.getMultipolygon().rings;

		if (rings.length !== 1 || this.descriptor.label) {
			return null;
		}

		const {nodes} = rings[0];
		const closed = nodes.length > 1 && nodes[0].equals(nodes[nodes.length - 1]);
		const ring = closed ? nodes.slice(1) : nodes;

		return getArcade({
			ring: ring.map(node => <Point>[node.x, node.y]),
			ground: ring.map(node => this.groundHeights.get(`${node.x},${node.y}`)),
			roads: this.arcadeRoads,
			scale: this.mercatorScale,
			floor,
			levels: this.descriptor.buildingLevels,
			wallTop,
			id: this.osmReference.id || 0
		});
	}

	/** The pillars under the upper floors, and the ceiling of the ground floor room */
	private addArcade(builder: Tile3DExtrudedGeometryBuilder, {room, canopy, pillars, pillarGround, ceiling}: Arcade): void {
		// Into the ground: the walls can start on the highest ground under the house, above the ground at a pillar
		const bottom = this.terrainMinHeight - FoundationDepth;

		pillars.forEach((corners, index) => {
			const baseTop = Math.min(ceiling, Math.max(bottom, pillarGround[index] + PillarBaseHeight));

			corners.forEach((p, i) => {
				const q = corners[(i + 1) % corners.length];
				const units = Math.hypot(q[0] - p[0], q[1] - p[1]);
				const width = units / this.mercatorScale / 4;

				const face = (low: number, high: number, textureId: number): void => {
					if (high <= low) {
						return;
					}

					const v0 = (low - pillarGround[index]) / 3.2;
					const v1 = (high - pillarGround[index]) / 3.2;
					builder.addPanel({
						position: [
							q[0], low, q[1], p[0], low, p[1], p[0], high, p[1],
							q[0], low, q[1], p[0], high, p[1], q[0], high, q[1]
						],
						normal: [(q[1] - p[1]) / units, 0, -(q[0] - p[0]) / units],
						uv: [width, v0, 0, v0, 0, v1, width, v0, 0, v1, width, v1],
						color: PillarColor,
						textureId
					});
				};
				face(bottom, baseTop, ExtrudedTextures.FacadeStoneWall);
				face(baseTop, ceiling, ExtrudedTextures.FacadePlasterWall);
			});
		});

		this.addArcadeCeiling(builder, room, ceiling, RoomCeilingColor);
		this.addArcadeCeiling(builder, canopy, ceiling, ArcadeSoffitColor);
	}

	private addArcadeCeiling(builder: Tile3DExtrudedGeometryBuilder, outline: Point[], ceiling: number, color: number): void {
		const triangles = earcut(outline.flat());

		for (let i = 0; i < triangles.length; i += 3) {
			let [a, b, c] = triangles.slice(i, i + 3).map(k => outline[k]);

			// It faces down
			if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0) {
				[b, c] = [c, b];
			}

			builder.addPanel({
				position: [a, b, c].flatMap(([x, z]) => [x, ceiling - CeilingDrop, z]),
				normal: [0, -1, 0],
				uv: [a, b, c].flatMap(([x, z]) => [x / this.mercatorScale / 10, z / this.mercatorScale / 10]),
				color,
				textureId: ExtrudedTextures.RoofConcrete
			});
		}
	}

	/** Without an arcade the shops have their signs on the wall: they are added to `signs` */
	private addShutters(
		signs: WallSign[], builder: Tile3DExtrudedGeometryBuilder, floor: number, wallTop: number, arcade: Arcade | null
	): void {
		for (const {type, nodes} of this.getMultipolygon().rings) {
			if (type !== Tile3DRingType.Outer) {
				continue;
			}

			const closed = nodes.length > 1 && nodes[0].equals(nodes[nodes.length - 1]);
			const ring = closed ? nodes.slice(1) : nodes;
			// Behind an arcade the shutters are on the wall which stepped back
			const panels = getShopFront({
				ring: arcade?.room ?? ring.map(node => <Point>[node.x, node.y]),
				ground: arcade?.ground ?? ring.map(node => this.groundHeights.get(`${node.x},${node.y}`)),
				roads: this.shopFrontRoads,
				scale: this.mercatorScale,
				floor,
				storey: (wallTop - floor) / Math.max(1, this.descriptor.buildingLevels),
				wallTop: arcade?.ceiling ?? wallTop,
				frontEdge: arcade?.frontEdge,
				id: this.osmReference.id || 0
			});

			if (!arcade) {
				signs.push(...getWallSigns({
					panels, roads: this.arcadeRoads, scale: this.mercatorScale, wallTop, id: this.osmReference.id || 0
				}));
			}

			if (arcade) {
				for (const shutter of panels) {
					for (const piece of arcadeShutter(shutter, this.mercatorScale)) {
						builder.addPanel(piece);
					}
				}
				return;
			}

			for (const {a, b, bottomA, bottomB, top, normal, color} of panels) {
				const width = Math.hypot(b[0] - a[0], b[1] - a[1]) / this.mercatorScale / ShutterTextureSize;
				const [bu, au, tu] = [bottomB, bottomA, top].map(y => y / ShutterTextureSize);

				builder.addPanel({
					position: [
						b[0], bottomB, b[1], a[0], bottomA, a[1], a[0], top, a[1],
						b[0], bottomB, b[1], a[0], top, a[1], b[0], top, b[1]
					],
					normal: [normal[0], 0, normal[1]],
					// The texture's ribs run along v, so u is the height
					uv: [bu, width, au, 0, tu, 0, bu, width, tu, 0, tu, width],
					color,
					textureId: ExtrudedTextures.RoofMetal
				});
			}
		}
	}

	private addIronRoof(builder: Tile3DExtrudedGeometryBuilder, terrainHeight: number): void {
		const {color, wallHeight, gableHeight} = this.ironRoof;
		const textureScale = 4;
		const wallBottom = this.descriptor.buildingHeight;
		const wallTop = wallBottom + wallHeight;

		const {skirt, facadeHeightOverride} = builder.addRoof({
			terrainHeight,
			type: RoofType.Gabled,
			buildingHeight: wallTop + gableHeight,
			minHeight: wallTop,
			height: gableHeight,
			direction: null,
			orientation: 'along',
			angle: null,
			textureId: ExtrudedTextures.RoofMetal,
			color,
			scaleX: textureScale,
			scaleY: textureScale,
			isStretched: false,
			flip: false
		});

		builder.addWalls({
			terrainHeight,
			levels: 1,
			windowWidth: textureScale * this.mercatorScale,
			minHeight: wallBottom,
			height: facadeHeightOverride ?? wallTop,
			skirt,
			color,
			textureIdWall: ExtrudedTextures.RoofMetal,
			textureIdWindow: ExtrudedTextures.RoofMetal,
			windowSeed: this.osmReference.id
		});
	}

	private handleGenericSurface(
		{
			textureId,
			isOriented,
			uvScale = 1,
			stretch = false,
			orientation = SurfaceBuilderOrientation.Along,
			zIndex,
			addUsageMask = false
		}: {
			textureId: number;
			isOriented: boolean;
			uvScale?: number;
			stretch?: boolean;
			orientation?: SurfaceBuilderOrientation;
			zIndex: number;
			addUsageMask?: boolean;
		}
	): Tile3DFeature[] {
		const {type: kind, surface, intersectionMaterial} = this.descriptor;
		const {chosen, source: ground} = chooseGround(this.osmReference, {kind, surface, intersectionMaterial}, this.mercatorScale);

		// A tag that says what the area has anyway changes nothing, not even how large its picture is
		if (chosen && chosen.textureId !== textureId) {
			({textureId, uvScale} = chosen);
			[isOriented, stretch] = [false, false];
		}

		const builder = new Tile3DProjectedGeometryBuilder(this.getMultipolygon());
		builder.setZIndex(zIndex);

		builder.addPolygon({
			height: 0,
			textureId: textureId,
			isOriented: isOriented,
			orientation: orientation,
			stretch: stretch,
			uvScale: uvScale,
			addUsageMask: addUsageMask
		});

		if (textureId in FringeWidths) {
			builder.addFringe({width: FringeWidths[textureId] * this.mercatorScale, textureId});
		}

		const features: Tile3DFeature[] = [{...builder.getGeometry(), ground} as Tile3DFeature];

		if (addUsageMask) {
			features.push(builder.getTerrainMaskGeometry());
		}

		return features;
	}

	private createTree(x: number, y: number, z: number): Tile3DInstance {
		const seed = Math.floor(x) + Math.floor(z);
		const rnd = new SeededRandom(seed);

		const rotation = rnd.generate() * Math.PI * 2;

		const textureIdList = getForestTextureIdFromType(this.descriptor.treeType);
		const textureId = textureIdList[Math.floor(rnd.generate() * textureIdList.length)];
		const textureScale = getTreeTextureScaling(textureId);

		const heightRange = getTreeHeightRangeFromTextureId(textureId);
		const height = heightRange[0] + rnd.generate() * (heightRange[1] - heightRange[0]);

		return {
			type: 'instance',
			instanceType: 'tree',
			x: x,
			y: y * this.mercatorScale,
			z: z,
			scale: height * textureScale * this.mercatorScale,
			rotation: rotation,
			seed: rnd.generate(),
			textureId: textureId
		};
	}


	private createShrub(x: number, y: number, z: number): Tile3DInstance {
		const seed = Math.floor(x) + Math.floor(z);
		const rnd = new SeededRandom(seed);

		const height = 0.9 + rnd.generate() * 0.25;
		const rotation = rnd.generate() * Math.PI * 2;

		return {
			type: 'instance',
			instanceType: 'shrubbery',
			x: x,
			y: y * this.mercatorScale,
			z: z,
			scale: height * this.mercatorScale,
			rotation: rotation
		};
	}

	private createGenericInstance(x: number, y: number, z: number, type: Tile3DInstanceType): Tile3DInstance {
		const seed = Math.floor(x) + Math.floor(z);
		const rnd = new SeededRandom(seed);

		const rotation = rnd.generate() * Math.PI * 2;

		return {
			type: 'instance',
			instanceType: type,
			x: x,
			y: y * this.mercatorScale,
			z: z,
			scale: this.mercatorScale,
			rotation: rotation
		};
	}

	private static getRoofTypeFromString(str: VectorAreaDescriptor['buildingRoofType']): RoofType {
		switch (str) {
			case 'flat':
				return RoofType.Flat;
			case 'gabled':
				return RoofType.Gabled;
			case 'gambrel':
				return RoofType.Gambrel;
			case 'hipped':
				return RoofType.Hipped;
			case 'pyramidal':
				return RoofType.Pyramidal;
			case 'onion':
				return RoofType.Onion;
			case 'dome':
				return RoofType.Dome;
			case 'round':
				return RoofType.Round;
			case 'skillion':
				return RoofType.Skillion;
			case 'mansard':
				return RoofType.Mansard;
			case 'quadrupleSaltbox':
				return RoofType.QuadrupleSaltbox;
			case 'saltbox':
				return RoofType.Saltbox;
		}

		console.error(`Roof type ${str} is not supported`);

		return RoofType.Flat;
	}

	private getRoofParams(noDefaultRoof: boolean): {
		type: RoofType;
		textureId: number;
		color: number;
		scaleX: number;
		scaleY: number;
		isStretched: boolean;
	} {
		const roofType = VectorAreaHandler.getRoofTypeFromString(this.descriptor.buildingRoofType);
		const roofMaterial = this.descriptor.buildingRoofMaterial;
		let roofColor = this.descriptor.buildingRoofColor;

		const materialToTextureId: Record<VectorAreaDescriptor['buildingRoofMaterial'], number> = {
			default: ExtrudedTextures.RoofConcrete,
			tiles: ExtrudedTextures.RoofTiles,
			metal: ExtrudedTextures.RoofMetal,
			concrete: ExtrudedTextures.RoofConcrete,
			thatch: ExtrudedTextures.RoofThatch,
			eternit: ExtrudedTextures.RoofEternit,
			grass: ExtrudedTextures.RoofGrass,
			glass: ExtrudedTextures.RoofGlass,
			tar: ExtrudedTextures.RoofTar
		};
		const textureIdToScale: Record<number, Vec2> = {
			[ExtrudedTextures.RoofTiles]: new Vec2(3, 3),
			[ExtrudedTextures.RoofMetal]: new Vec2(4, 4),
			[ExtrudedTextures.RoofConcrete]: new Vec2(10, 10),
			[ExtrudedTextures.RoofThatch]: new Vec2(8, 8),
			[ExtrudedTextures.RoofEternit]: new Vec2(5, 5),
			[ExtrudedTextures.RoofGrass]: new Vec2(12, 12),
			[ExtrudedTextures.RoofGlass]: new Vec2(4, 4),
			[ExtrudedTextures.RoofTar]: new Vec2(4, 4),
		};

		if (roofType === RoofType.Flat && roofMaterial === 'default' && !noDefaultRoof) {
			const defaultTextures = [
				ExtrudedTextures.RoofGeneric1,
				ExtrudedTextures.RoofGeneric2,
				ExtrudedTextures.RoofGeneric3,
				ExtrudedTextures.RoofGeneric4
			];

			return {
				type: roofType,
				textureId: defaultTextures[(this.osmReference.id || 0) % defaultTextures.length],
				color: roofColor,
				scaleX: 1,
				scaleY: 1,
				isStretched: true
			};
		}

		if (noDefaultRoof && roofMaterial === 'default') {
			roofColor = 0xBBBBBB;
		}

		const id = materialToTextureId[roofMaterial];
		const scale = textureIdToScale[id] ?? new Vec2(1, 1);

		return {
			type: roofType,
			textureId: id,
			color: roofColor,
			scaleX: scale.x,
			scaleY: scale.y,
			isStretched: false
		};
	}

	private getFacadeParams(): {
		windowWidth: number;
		color: number;
		textureIdWindow: number;
		textureIdWall: number;
	} {
		const material = this.descriptor.buildingFacadeMaterial;
		let color = this.descriptor.buildingFacadeColor;
		const hasWindows = this.descriptor.buildingWindows;

		const materialToTextureId: Record<VectorAreaDescriptor['buildingFacadeMaterial'], {
			wall: number;
			window: number;
			width: number;
		}> = {
			plaster: {
				wall: ExtrudedTextures.FacadePlasterWall,
				window: ExtrudedTextures.FacadePlasterWindow,
				width: 4
			},
			glass: {
				wall: ExtrudedTextures.FacadeGlass,
				window: ExtrudedTextures.FacadeGlass,
				width: 4
			},
			brick: {
				wall: ExtrudedTextures.FacadeBrickWall,
				window: ExtrudedTextures.FacadeBrickWindow,
				width: 4
			},
			wood: {
				wall: ExtrudedTextures.FacadeWoodWall,
				window: ExtrudedTextures.FacadeWoodWindow,
				width: 4
			},
			cementBlock: {
				wall: ExtrudedTextures.FacadeBlockWall,
				window: ExtrudedTextures.FacadeBlockWindow,
				width: 4
			},
			tile: {
				wall: ExtrudedTextures.FacadeTileWall,
				window: ExtrudedTextures.FacadeTileWindow,
				width: 4
			},
			pebble: {
				wall: ExtrudedTextures.FacadePebbleWall,
				window: ExtrudedTextures.FacadePebbleWindow,
				width: 4
			},
			stone: {
				wall: ExtrudedTextures.FacadeStoneWall,
				window: ExtrudedTextures.FacadeStoneWindow,
				width: 4
			}
		};

		const params = materialToTextureId[material] ?? materialToTextureId.plaster;

		return {
			windowWidth: params.width * this.mercatorScale,
			color,
			textureIdWall: params.wall,
			textureIdWindow: hasWindows ? params.window : params.wall
		};
	}

	private static simplifyNodes(nodes: VectorNode[]): VectorNode[] {
		return <VectorNode[]>Simplify(nodes, 0.5, false);
	}
}
