import type {Coast} from "../../../../mapmoor/earthworks";
import type {ArmourFootprint, ArmourMound, ArmourRules, ArmourShape, BarrierOnTile, ShoreOnTile} from "../../../../mapmoor/shore";
import {QuayTop} from "~/lib/earthworks/coast";
import getMapmoor from "~/lib/mapmoor";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

// The tetrapods on the breakwaters of this game (#1069): which models, how many, and how big. Where they lie is the
// business of mapmoor's `stackArmour` (src/tile3d/shore/breakwaterArmour.ts there), which knows nothing of this game

/** Of `nature/tetrapod.glb` and `nature/sea_rock_mid.glb` in meshmoor, at size 1. Meters */
const TetrapodHeight = 1.4;
const RockHeight = 5.71;
/** How far each reaches from its middle at size 1, from the same models. Meters */
const TetrapodReach = 0.71;
const RockReach = 3.24;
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
	openStep: 6,
	// Without a basin drawn: a harbour is seldom wider than this, and one way out of five meeting land makes it the inside
	openFar: 250,
	openFarStep: 10,
	fan: [-40, -20, 0, 20, 40],
	probeGrid: 1
};

/** Where the survey has ground above the water by the wall (the heap itself, often, or sand), the pieces lie on it,
 * this much of them in it */
const IntoGround = 0.45;
/** Where the ground as it is drawn is this much higher than the top of the breakwater, the water of the map is not the
 * sea there (a lake, or land the heights have above it): nothing goes there, or all of it would lie in the ground. Meters */
const OverTop = 0.5;

/** Of breakwaters and groynes the map has as lines, where it has no width for them. Meters */
export const LineWidth: Record<BarrierOnTile['kind'], number> = {breakwater: 8, groyne: 5};

const toShape = (outline: ShoreOnTile['ports'][number]): ArmourShape => outline.map(({points}) => points);

const toMound = ({kind, width, line, outline}: BarrierOnTile, scale: number): ArmourMound => ({
	...(outline ? {shape: toShape(outline)} : {line, halfWidth: (width ?? LineWidth[kind]) / 2 * scale}),
	// a groyne goes out into the sea, which is on both sides of it
	bothSides: kind === 'groyne'
});

/** What a piece of `getArmourOnTile` takes of the water, for who moves on the ground (mapmoor's `stampArmour`) */
export const getArmourFootprint = ({instanceType, x, z, scale}: Tile3DInstance): ArmourFootprint =>
	({x, z, radius: (instanceType === 'seaRock' ? RockReach : TetrapodReach) * scale});

/** How much of the water such an instance takes, from above, and how high it stands. `y`, `scale`: of the instance */
export const getArmourBlock = (type: 'tetrapod' | 'seaRock', y: number, scale: number): {radius: number; top: number} => ({
	radius: (type === 'seaRock' ? RockReach : TetrapodReach) * scale, top: y + (type === 'seaRock' ? RockHeight : TetrapodHeight) * scale
});

/** `own` and `around` as for the coast: the eight tiles around moved to where they lie. Tile units. `heights` as for
 * the other instances: x, z pairs in map units, answers in meters */
export default async function getArmourOnTile(
	own: ShoreOnTile, around: ShoreOnTile[], coast: Pick<Coast, 'isWater' | 'getSurface' | 'getHeight'>,
	heights: ((positions: Float64Array) => Promise<Float64Array>) | undefined,
	isClear: ((at: [number, number]) => boolean) | undefined, tileX: number, tileY: number, size: number, scale: number
): Promise<Tile3DInstance[]> {
	const all = [own, ...around];
	const breakwaters = all.flatMap(shore => shore.breakwaters ?? []).map(toShape);
	// Cut at the edges of the tiles: each tile has its piece of the line, and they meet
	const mounds = all.flatMap(shore => shore.barriers ?? []).map(barrier => toMound(barrier, scale));

	if (breakwaters.length + mounds.length === 0) {
		return [];
	}

	const stacked = getMapmoor().stackArmour({
		breakwaters,
		mounds,
		basins: all.flatMap(shore => shore.basins).map(toShape),
		isWater: (x, z) => coast.isWater(x, z),
		isClear: isClear && ((x, z): boolean => isClear([x, z])),
		from: [0, 0],
		to: [size, size],
		// as `moveShore` puts the tiles around
		origin: [-tileY * size, tileX * size],
		unit: scale,
		grid: ArmourOfTaiwan.spacing * GridScale
	}, ArmourOfTaiwan);
	// The ground of the coast, not that of the survey: the survey has the quays and the hills around on the water too
	const pieces = stacked.filter(({x, z}) => coast.getHeight(x, z) / scale <= ArmourOfTaiwan.top + OverTop);

	// The map has water there, the survey has ground above it: else they are buried in it
	const ground = heights && pieces.length > 0 ? await heights(new Float64Array(pieces.flatMap(({x, z}) => [x, z]))) : null;
	const highest = ArmourOfTaiwan.top - ArmourOfTaiwan.below;

	return pieces.map(({kind, x, y, z, rotation, scale: size}, i): Tile3DInstance => {
		const height = (kind === 'rock' ? RockHeight : TetrapodHeight) * size;
		const onGround = ground && ground[i] > coast.getSurface(x, z) / scale ? Math.min(ground[i] - height * IntoGround, highest - height) : -Infinity;

		return {
			type: 'instance',
			instanceType: kind === 'rock' ? 'seaRock' : 'tetrapod',
			x,
			y: Math.max(y, onGround) * scale,
		z,
			scale: size * scale,
			rotation
		};
	});
}
