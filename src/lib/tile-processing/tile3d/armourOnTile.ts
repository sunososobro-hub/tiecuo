import {QuayTop} from "~/lib/earthworks/coast";
import stackArmour, {ArmourRules, ArmourShape} from "~/lib/tile-processing/tile3d/breakwaterArmour";
import {ShoreOnTile} from "~/lib/tile-processing/tile3d/coastSource";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

// The tetrapods on the breakwaters of this game (#1069): which models, how many, and how big. Where they lie is the
// business of `breakwaterArmour`, which knows nothing of this game

/** Of `nature/tetrapod.glb` and `nature/sea_rock_mid.glb` in meshmoor, at size 1. Meters */
const TetrapodHeight = 1.4;
const RockHeight = 5.71;
/** Map units to a meter near the middle of Taiwan: the grid has the same step on every tile */
const GridScale = 1.09;

export const ArmourOfTaiwan: ArmourRules = {
	spacing: 2.3,
	jitter: 0.22,
	band: 7,
	top: QuayTop,
	below: 0.3,
	bed: -2.5,
	// tetrapods of 2 to 3 meters, the usual ones of the harbours here
	tetrapodSize: [1.45, 2.05],
	rockSize: [0.22, 0.34],
	tetrapodHeight: TetrapodHeight,
	rockHeight: RockHeight,
	rockShare: 0.08,
	basinNear: 60,
	basinClear: 8,
	openReach: 80,
	openStep: 6
};

const toShape = (outline: ShoreOnTile['ports'][number]): ArmourShape => outline.map(({points}) => points);

/** `own` and `around` as for the coast: the eight tiles around moved to where they lie. Tile units */
export default function getArmourOnTile(
	own: ShoreOnTile, around: ShoreOnTile[], isWater: (x: number, z: number) => boolean,
	isClear: ((at: [number, number]) => boolean) | undefined, tileX: number, tileY: number, size: number, scale: number
): Tile3DInstance[] {
	const all = [own, ...around];
	const breakwaters = all.flatMap(shore => shore.breakwaters ?? []).map(toShape);

	if (!(own.breakwaters?.length || around.some(shore => shore.breakwaters?.length))) {
		return [];
	}

	const pieces = stackArmour({
		breakwaters,
		basins: all.flatMap(shore => shore.basins).map(toShape),
		isWater,
		isClear: isClear && ((x, z): boolean => isClear([x, z])),
		from: [0, 0],
		to: [size, size],
		// as `moveShore` puts the tiles around
		origin: [-tileY * size, tileX * size],
		unit: scale,
		grid: ArmourOfTaiwan.spacing * GridScale
	}, ArmourOfTaiwan);

	return pieces.map(({kind, x, y, z, rotation, scale: size}): Tile3DInstance => ({
		type: 'instance',
		instanceType: kind === 'rock' ? 'seaRock' : 'tetrapod',
		x,
		y: y * scale,
		z,
		scale: size * scale,
		rotation
	}));
}
