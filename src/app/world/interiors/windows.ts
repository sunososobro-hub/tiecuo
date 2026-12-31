import type {Window} from "../../../lib/game/climb";
import type {Exit} from "../../../lib/game/hiding";
import type {House} from "./housePlan";

// Which holes of an opened house one can get in and out through (#770): its windows and balcony doors, not its doors

/** Metres */
const Widths = [0.5, 2.6];
/** From the middle of the hole to where one lands; farther out of a balcony door, past the balcony */
const Landing = 0.7;
const OverBalcony = 1.7;
/** Where one stands before getting out by it */
const Before = 0.5;

/**
 * Whether the point is within the plan of a townhouse of parts, arcade and all. A map building opened at the same place
 * has holes that are not seen there: going through one would be going through the shutter
 */
export const isWithinTownhouse = ({frame, unit}: House, x: number, z: number): boolean => {
	if (!frame) {
		return false;
	}

	const [dx, dz] = [x - frame.x, z - frame.z];
	const [sin, cos] = [Math.sin(frame.turn), Math.cos(frame.turn)];
	const along = dx * sin + dz * cos;

	return Math.abs(dx * cos - dz * sin) <= frame.halfWidth + 0.6 * unit && along <= 0.6 * unit && along >= -frame.back - 0.6 * unit;
};

/** The windows of the ground floor one can get out by, for those who flee (#812). Coordinates of its tile */
export function groundExits(house: House): Exit[] {
	const {unit, storeys: [ground]} = house;
	const exits: Exit[] = [];

	for (const side of ground?.sides ?? []) {
		const length = Math.hypot(side.bx - side.ax, side.bz - side.az);

		for (const gap of side.isPartition ? [] : side.gaps) {
			const width = (gap.to - gap.from) / unit;
			const sill = gap.bottom - ground.floorHeight;

			if (gap.kind === 'door' || width < Widths[0] || width > Widths[1] || sill / unit < 0.5) {
				continue;
			}

			const share = (gap.from + gap.to) / 2 / length;
			const x = side.ax + (side.bx - side.ax) * share;
			const z = side.az + (side.bz - side.az) * share;
			const at = (metres: number): {x: number; z: number} => ({x: x + side.inX * metres * unit, z: z + side.inZ * metres * unit});

			exits.push({inside: at(Before), outside: at(-Landing), sill});
		}
	}

	return exits;
}

/** The nearest window of the house that one at this place could go through, coordinates of its tile, and how near in metres */
export function findHouseWindow(house: House, x: number, z: number, feet: number): {window: Window; far: number} | null {
	const {unit, storeys} = house;
	let best: {window: Window; far: number} = null;

	storeys.forEach(({sides, floorHeight}, storey) => {
		for (const side of sides) {
			const length = Math.hypot(side.bx - side.ax, side.bz - side.az);

			for (const gap of side.isPartition ? [] : side.gaps) {
				const width = (gap.to - gap.from) / unit;
				const sill = (gap.bottom - floorHeight) / unit;
				const isBalcony = storey > 0 && sill < 0.5;

				if (gap.kind === 'door' || width < Widths[0] || width > Widths[1] || (sill < 0.5 && !isBalcony)) {
					continue;
				}

				const share = (gap.from + gap.to) / 2 / length;
				const holeX = side.ax + (side.bx - side.ax) * share;
				const holeZ = side.az + (side.bz - side.az) * share;
				const [dx, dz] = [(x - holeX) / unit, (z - holeZ) / unit];
				const depth = dx * side.inX + dz * side.inZ;
				const along = Math.abs(dx * side.inZ - dz * side.inX);
				const height = (feet - floorHeight) / unit;
				const isWayOut = depth > 0;
				const isNear = isWayOut ?
					depth < 1.8 && height > -0.5 && height < 0.8 :
					depth > -2.6 && height > -0.9 && height < 1.4;
				const far = Math.hypot(depth, along);

				if (!isNear || along > width / 2 + 0.6 || (best && best.far <= far)) {
					continue;
				}

				const out = isWayOut ? (isBalcony ? OverBalcony : Landing) * -1 : Landing;

				best = {far, window: {
					id: `${Math.round(holeX / unit * 2)}:${Math.round(holeZ / unit * 2)}:${storey}`,
					hole: {x: holeX, z: holeZ, feet: gap.bottom},
					to: {x: holeX + side.inX * out * unit, z: holeZ + side.inZ * out * unit, feet: floorHeight},
					isWayOut
				}};
			}
		}
	});

	return best;
}
