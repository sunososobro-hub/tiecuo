import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import AABB3D from "~/lib/math/AABB3D";
import {
	HouseFarDistance,
	HouseMidDistance,
	HouseNearDistance,
	HouseRecipes
} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {ShopSignCount} from "~/lib/tile-processing/tile3d/taiwan/shopSigns";
import {ScooterColors} from "~/lib/tile-processing/tile3d/taiwan/scooterColors";

/** Metres from the camera to the last ones, as in objects/models/plantPlacing.ts */
const BananaDistance = 700;
const RiceDistance = 180;
/** Groves reach far. From where on they are flat depends on the picture (objects/models/flatPlants.ts), here they are nowhere */
const BetelPalmDistance = 1500;
const AcaciaDistance = 900;
/** From the middle of a tile to its farthest corner, and some more */
const TileRadius = 455;

const getWholeTile = (distance: number): LODConfig => ({
	structure: InstanceStructure.Generic,
	LOD0MaxDistance: distance + TileRadius,
	LOD1MaxDistance: 0,
	LOD1Fraction: 0
});

const getLevel = (source: Tile3DInstanceType, from: number, to: number): LODConfig => ({
	structure: InstanceStructure.Generic,
	LOD0MaxDistance: to,
	LOD1MaxDistance: 0,
	LOD1Fraction: 0,
	source,
	range: [from, to]
});

function inTwoLevels<N extends Tile3DInstanceType, F extends Tile3DInstanceType>(near: N, far: F, middle: number, end: number): Record<N | F, LODConfig> {
	return <Record<N | F, LODConfig>>{[near]: {...getLevel(near, 0, middle), LOD0MaxDistance: end}, [far]: getLevel(near, middle, end)};
}

/** Metres from the camera: farther parked scooters are drawn with half the triangles */
export const ScooterNearDistance = 45;
const ScooterFarDistance = 600;

/** Things along the street */
export type RoadsideType = 'streetLamp' | 'transformerBox' | 'mailboxPair' | 'trafficCone'
	| 'litter_bricks' | 'litter_glass' | 'litter_paper' | 'trash_bags';

export type Tile3DInstanceType = 'tree' | 'adColumn' | 'transmissionTower' | 'utilityPole' | 'plainPole' | 'plainPoleTransformer' | 'wire' | 'hydrant'
	| 'trackedCrane' | 'towerCrane' | 'bench' | 'picnicTable' | 'busStop' | 'windTurbine' | 'shrubbery'
	| 'memorial' | 'statueSmall' | 'statueBig' | 'sculpture' | 'betelPalm' | 'betelPalmFlat' | 'banana' | 'rice' | 'acacia' | 'acaciaFlat' | 'riverRocks' | 'riverRocksFar' | 'giantTaro' | 'townShrub' | 'flowerPot' | 'trafficLight' | RoadsideType
	| 'steelFloorNet' | 'steelFloorSlab' | 'steelFloorFrame' | 'steelTop' | 'siteFence' | 'bollard' | 'tyreFender' | 'tetrapod' | 'seaRock' | 'seaRockFar' | ScooterInstanceType | ShopSignInstanceType | HouseInstanceType;

/** A parked scooter in one of the `ScooterColors`. The tile only stores `scooter<color>`, `Far` is how it is drawn from a distance */
export type ScooterInstanceType = `scooter${number}` | `scooter${number}Far`;

/** The boards of one of the `ShopSigns` on the front of a townhouse */
export type ShopSignInstanceType = `shopSign${number}`;

/** Townhouses are drawn in three levels of detail, chosen per house and not per tile. The tile only stores `house<recipe>` */
export type HouseInstanceType = `house${number}` | `house${number}Mid` | `house${number}Far`;

export enum InstanceStructure {
	Generic,
	Tree,
	Advanced,
	/** As the generic one, and wider, higher and deeper than the model: the windows of plain blocks (#1330) */
	Stretched
}

export interface InstanceStructureSchema {
	componentsPerInstance: number;
	getComponents(instance: Tile3DInstance): number[];
	transformBoundingBox(boundingBox: AABB3D, components: number[]): AABB3D;
}

export const InstanceStructureSchemas: Record<InstanceStructure, InstanceStructureSchema> = {
	[InstanceStructure.Generic]: {
		componentsPerInstance: 5,
		getComponents(instance: Tile3DInstance): number[] {
			return [instance.x, instance.y, instance.z, instance.scale, instance.rotation];
		},
		transformBoundingBox(boundingBox: AABB3D, components: number[]): AABB3D {
			const [x, y, z, scale, rotation] = components;
			return boundingBox
				.scaleScalar(scale)
				.rotate2D(rotation)
				.move(x, y, z);
		}
	},
	[InstanceStructure.Tree]: {
		componentsPerInstance: 6,
		getComponents(instance: Tile3DInstance): number[] {
			return [instance.x, instance.y, instance.z, instance.scale, instance.rotation, instance.textureId];
		},
		transformBoundingBox(boundingBox: AABB3D, components: number[]): AABB3D {
			const [x, y, z, scale, rotation] = components;
			return boundingBox
				.scaleScalar(scale)
				.rotate2D(rotation)
				.move(x, y, z);
		}
	},
	[InstanceStructure.Stretched]: {
		componentsPerInstance: 8,
		getComponents({x, y, z, scale, rotation, scaleX = 1, scaleY = 1, scaleZ = 1}: Tile3DInstance): number[] {
			return [x, y, z, scale, rotation, scaleX, scaleY, scaleZ];
		},
		transformBoundingBox(boundingBox: AABB3D, components: number[]): AABB3D {
			const [x, y, z, scale, rotation, scaleX, scaleY, scaleZ] = components;
			return boundingBox
				.scale(scale * scaleX, scale * scaleY, scale * scaleZ)
				.rotate2D(rotation)
				.move(x, y, z);
		}
	},
	[InstanceStructure.Advanced]: {
		componentsPerInstance: 9,
		getComponents(instance: Tile3DInstance): number[] {
			return [
				instance.x, instance.y, instance.z,
				instance.scaleX, instance.scaleY, instance.scaleZ,
				instance.rotationX, instance.rotationY, instance.rotationZ
			];
		},
		transformBoundingBox(boundingBox: AABB3D, components: number[]): AABB3D {
			const [
				x, y, z,
				scaleX, scaleY, scaleZ,
				rotationX, rotationY, rotationZ
			] = components;

			return boundingBox
				.scale(scaleX, scaleY, scaleZ)
				.rotateEuler(rotationX, rotationY, rotationZ)
				.move(x, y, z);
		}
	}
};

export interface LODConfig {
	/** Take the instances of this type, but only those within the distance range [from, to) */
	source?: Tile3DInstanceType;
	range?: [number, number];
	/** Not drawn into shadow maps: the next level of detail is used instead */
	noShadow?: boolean;
	structure: InstanceStructure;
	LOD0MaxDistance: number;
	LOD1MaxDistance: number;
	LOD1Fraction: number;
}

export const Tile3DInstanceLODConfig: Record<Tile3DInstanceType, LODConfig> = {
	tree: {
		structure: InstanceStructure.Tree,
		LOD0MaxDistance: 2000,
		LOD1MaxDistance: 5000,
		LOD1Fraction: 0.5
	},
	shrubbery: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1200,
		LOD1MaxDistance: 2500,
		LOD1Fraction: 0.5,
	},
	adColumn: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	transmissionTower: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 3000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	// A pole is a fifth of a pixel wide from there, a wire a twentieth
	utilityPole: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1500,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	// The plain ones of villages (mapmoor#162)
	plainPole: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1500,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	plainPoleTransformer: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1500,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	wire: {
		structure: InstanceStructure.Advanced,
		LOD0MaxDistance: 900,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	hydrant: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	trackedCrane: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 2000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	steelFloorNet: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 3000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	steelFloorSlab: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 3000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	steelFloorFrame: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 3000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	steelTop: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 3000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	siteFence: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1500,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	towerCrane: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 3000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	bench: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	picnicTable: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	busStop: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	windTurbine: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 5000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	memorial: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 2000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	statueSmall: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	statueBig: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	sculpture: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 1000,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	// What is grown goes by its own distances, like the taro (Plants.ts)
	betelPalm: getWholeTile(BetelPalmDistance),
	betelPalmFlat: getLevel('betelPalm', BetelPalmDistance, BetelPalmDistance),
	banana: getWholeTile(BananaDistance),
	rice: getWholeTile(RiceDistance),
	acacia: getWholeTile(AcaciaDistance),
	acaciaFlat: getLevel('acacia', AcaciaDistance, AcaciaDistance),
	// The tile stores the first of each pair, and each one is drawn in one of the two by its distance
	...inTwoLevels('riverRocks', 'riverRocksFar', 60, 350),
	// The armour of breakwaters (armourOnTile.ts). A tetrapod has 192 triangles and no farther model
	tetrapod: getLevel('tetrapod', 0, 600),
	...inTwoLevels('seaRock', 'seaRockFar', 80, 600),
	// Each plant goes by its own distance (Plants.ts): this is for the whole tile
	giantTaro: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 400,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	townShrub: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 800,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	flowerPot: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 500,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	trafficLight: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 700,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	streetLamp: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 700,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	transformerBox: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 400,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	mailboxPair: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 400,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	trafficCone: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 250,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	// litter: measured to the middle of the tile, so as far as flower pots; each one goes by its own size (`smallestSeen`)
	litter_bricks: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 500,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	litter_glass: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 500,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	litter_paper: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 500,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	trash_bags: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 500,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	// The edge of a quay (mapmoor's `getQuayFittings`)
	bollard: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 500,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	tyreFender: {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 500,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0,
	},
	// power lines, etc.
};

export default interface Tile3DInstance extends Tile3DFeature {
	type: 'instance';
	instanceType: Tile3DInstanceType;
	x: number;
	y: number;
	z: number;
	scale?: number;
	rotation?: number;
	scaleX?: number;
	scaleY?: number;
	scaleZ?: number;
	rotationX?: number;
	rotationY?: number;
	rotationZ?: number;
	textureId?: number;
	seed?: number;
}

for (let i = 0; i < HouseRecipes.length; i++) {
	const levels: [HouseInstanceType, number, number][] = [
		[`house${i}`, 0, HouseNearDistance],
		[`house${i}Mid`, HouseNearDistance, HouseMidDistance],
		[`house${i}Far`, HouseMidDistance, HouseFarDistance]
	];

	for (const [name, from, to] of levels) {
		Tile3DInstanceLODConfig[name] = {
			structure: InstanceStructure.Generic,
			LOD0MaxDistance: HouseFarDistance,
			LOD1MaxDistance: 0,
			LOD1Fraction: 0,
			source: `house${i}`,
			range: [from, to],
			noShadow: from === 0
		};
	}
}

for (let i = 0; i < ScooterColors.length; i++) {
	const levels: [ScooterInstanceType, number, number][] = [
		[`scooter${i}`, 0, ScooterNearDistance],
		[`scooter${i}Far`, ScooterNearDistance, ScooterFarDistance]
	];

	for (const [name, from, to] of levels) {
		Tile3DInstanceLODConfig[name] = {
			structure: InstanceStructure.Generic,
			LOD0MaxDistance: ScooterFarDistance,
			LOD1MaxDistance: 0,
			LOD1Fraction: 0,
			source: `scooter${i}`,
			range: [from, to]
		};
	}
}

for (let i = 0; i < ShopSignCount; i++) {
	Tile3DInstanceLODConfig[`shopSign${i}`] = {
		structure: InstanceStructure.Generic,
		LOD0MaxDistance: 600,
		LOD1MaxDistance: 0,
		LOD1Fraction: 0
	};
}
