import type {RoadSurface, TileFeature} from "../../../../../mapmoor/roads";
import getMapmoor from "~/lib/mapmoor";
import SeededRandom from "~/lib/math/SeededRandom";
import Vec2 from "~/lib/math/Vec2";
import Tile3DProjectedGeometryBuilder from "~/lib/tile-processing/tile3d/builders/Tile3DProjectedGeometryBuilder";
import {Tile3DRingType} from "~/lib/tile-processing/tile3d/builders/Tile3DRing";
import type {ShoreOnTile} from "~/lib/tile-processing/tile3d/coastSource";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import Tile3DTerrainMaskGeometry from "~/lib/tile-processing/tile3d/features/Tile3DTerrainMaskGeometry";
import {getGroundChoices} from "~/lib/tile-processing/tile3d/groundMaterials";
import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import PartHandler from "~/lib/tile-processing/tile3d/handlers/PartHandler";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import {HouseDepth, HouseRecipes, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {MappedLot} from "~/lib/tile-processing/tile3d/taiwan/mappedHouses";
import {ScooterColors} from "~/lib/tile-processing/tile3d/taiwan/scooterColors";
import {ShopSignCount} from "~/lib/tile-processing/tile3d/taiwan/shopSigns";
import {ProjectedTextures, SlabSize} from "~/lib/tile-processing/tile3d/textures";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";

// The townhouses of a tile, and with them what a town has along its roads: that comes from mapmoor (`createStreet`).
// The rules are explained in docs/map-rules.md. All sizes are in meters

/** The share of tall houses (three upper floors) by themselves, and in a row along a street; and of those with a shop */
const TallShare = 0.15;
const StreetTallShare = 0.7;
const SignProbability = 0.85;

/** Concrete around a house: up to the road, and a yard behind it */
const FrontSlab = 0.6;
const YardDepth: [number, number] = [1.2, 4.5];

interface House extends MappedLot {
	recipe: number;
	y: number;
	/** If there is a shop */
	sign?: number;
}

export interface TownOptions {
	map: VectorFeatureCollection;
	x: number;
	y: number;
	/** Mercator meters in a meter */
	scale: number;
	lots?: MappedLot[];
	/** Nothing stands on it */
	roadSurface?: Pick<RoadSurface, 'shape' | 'getKerbLines'>;
	/** Water and harbours, for the scooters along them */
	shore?: ShoreOnTile;
}

export default class TaiwanTownHandler implements Handler {
	private readonly scale: number;
	private readonly houses: House[];
	private readonly street: PartHandler;

	public constructor({map, x, y, scale, lots = [], roadSurface = null, shore = null}: TownOptions) {
		this.scale = scale;
		this.houses = TaiwanTownHandler.createHouses(lots);
		this.street = new PartHandler(getMapmoor().createStreet({
			map, x, y, scale, lots, roadSurface, shore,
			ground: {materialNumbers: MaterialNumbers, choices: getGroundChoices()}, scooterColors: ScooterColors.length, houseWidth: HouseWidth
		}));
	}

	public setMercatorScale(): void {
	}

	public getRequestedHeightPositions(): RequestedHeightParams {
		const street = this.street.getRequestedHeightPositions();
		const corners = this.houses.flatMap(house => [[-1, 0], [1, 0], [1, -HouseDepth], [-1, -HouseDepth]]
			.flatMap(([x, z]) => this.toWorld(house, x * HouseWidth / 2, z)));

		if (corners.length === 0) {
			return street;
		}

		return {
			positions: new Float64Array([...corners, ...street?.positions ?? []]),
			callback: (heights: Float64Array): void => {
				this.houses.forEach((house, i) => house.y = Math.max(...heights.slice(i * 4, i * 4 + 4)));
				street?.callback(heights.slice(corners.length / 2));
			}
		};
	}

	public getFeatures(): Tile3DFeature[] {
		const street = <TileFeature[]>this.street.getFeatures();
		const slabs: number[] = [];
		const things = street.findIndex(({type}) => type === 'instance');
		const [ground, standing] = things < 0 ? [street, []] : [street.slice(0, things), street.slice(things)];

		return [
			...this.houses.map(house => this.createSlab(house, slabs)),
			...ground,
			// The ground turns to concrete, soil and gravel around these, as around the drawn buildings (terrain.frag)
			...(slabs.length > 0 ? [<Tile3DTerrainMaskGeometry>{type: 'mask', positionBuffer: new Float32Array(slabs)}] : []),
			...this.houses.map(house => this.createInstance(house, `house${house.recipe}`)),
			...this.houses.filter(({sign}) => sign !== undefined).map(house => this.createInstance(house, `shopSign${house.sign}`)),
			...standing
		];
	}

	private createInstance({x, y, z, fx, fz}: House, type: string): Tile3DInstance {
		return {
			type: 'instance',
			instanceType: <Tile3DInstance['instanceType']>type,
			x: x * this.scale,
			y: y * this.scale,
			z: z * this.scale,
			scale: this.scale,
			rotation: Math.atan2(fx, fz)
		};
	}

	private static createHouses(lots: MappedLot[]): House[] {
		const lastSigns: number[] = [];

		return lots.map(lot => {
			const rnd = new SeededRandom(lot.id);
			const isInRow = lot.strip !== undefined;
			const house: House = {...lot, y: 0, recipe: this.pickRecipe(rnd, isInRow ? StreetTallShare : TallShare)};

			if (isInRow && rnd.generate() < SignProbability) {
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

	private static pickRecipe(rnd: SeededRandom, tallShare: number): number {
		const random = rnd.generate();
		const floors = random < tallShare ? 3 : (random < tallShare + (1 - tallShare) * 0.65 ? 2 : 1);
		const candidates = HouseRecipes.map((_, i) => i).filter(i => HouseRecipes[i].floors.length === floors);

		return candidates[Math.floor(rnd.generate() * candidates.length)];
	}

	private createSlab(house: House, slabs: number[]): Tile3DFeature {
		const rnd = new SeededRandom(Math.floor(house.x * 131 + house.z * 17));
		const back = -HouseDepth - YardDepth[0] - rnd.generate() * (YardDepth[1] - YardDepth[0]);
		const half = HouseWidth / 2;
		const front = house.strip ?? FrontSlab;
		const builder = new Tile3DProjectedGeometryBuilder();
		const corners = [
			[-half, front], [half, front], [half, back], [-half, back], [-half, front]
		].map(([x, z]) => new Vec2(...this.toWorld(house, x, z)));

		builder.addRing(Tile3DRingType.Outer, corners);
		slabs.push(...[0, 1, 2, 0, 2, 3].flatMap(i => [corners[i].x, corners[i].y]));
		builder.setZIndex(ZIndexMap.Construction);
		builder.addPolygon({
			height: 0,
			textureId: ProjectedTextures.Concrete,
			uvScale: SlabSize * this.scale
		});

		return builder.getGeometry();
	}

	/** In the units of the tile */
	private toWorld({x, z, fx, fz}: House, localX: number, localZ: number): [number, number] {
		return [(x + fz * localX + fx * localZ) * this.scale, (z - fx * localX + fz * localZ) * this.scale];
	}
}
