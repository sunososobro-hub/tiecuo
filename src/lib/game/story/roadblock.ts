// The one roadblock of the survival story (#1148, W6): on the street of the shop nearest to the player's home, on the side towards home.
// One lane stays open: nobody is kept from getting home. Pure numbers
import type {Footprint} from "../footprint";
import type {Placed, RoadLine} from "../traffic";
import {findStreet, getHalf, placeOn, StreetPath} from "./streetPath";
import type {TownNumbers} from "./town";

export interface Roadblock {
	/** What stands across the road, and is in everybody's way */
	barriers: Footprint[];
	cones: Placed[];
	/** Where the two who ask stand, looking at who comes through */
	guards: Placed[];
	/** In the middle of the way that is left, and how wide that is, metres */
	gap: Placed;
	gapWidth: number;
}

/** The model, metres: across the road, and along it */
const BarrierWide = 2.9;
const BarrierDeep = 1.32;
/** A car and the arms of somebody beside it get through, metres */
export const LeastGap = 3.2;
/** Half as wide the road has to be for that, metres */
const LeastHalf = 2.2;
/** Not nearer to the end of the street than this: a corner is no place for it */
const FromEnd = 14;
const MostBarriers = 4;

/** At `s` metres along the street: barriers from its left edge on, seen the way `isForward` says, and the way through at the right */
export function buildRoadblock(street: StreetPath, s: number, isForward: boolean): Roadblock {
	const half = getHalf(street, s);
	const sign = isForward ? 1 : -1;
	const at = (ahead: number, aside: number): Placed => {
		const {x, z, heading} = placeOn(street, s + ahead * sign, aside * sign);

		return {x, z, heading: heading + (isForward ? 0 : Math.PI)};
	};
	const count = Math.max(1, Math.min(MostBarriers, Math.floor((2 * half - LeastGap) / BarrierWide)));
	// on a narrow road the first one stands half beside it
	const inner = Math.min(half - LeastGap, -half + count * BarrierWide);
	const middles = Array.from({length: count}, (_, i) => inner - (i + 0.5) * BarrierWide);

	return {
		// one behind the other by turns, as they are pushed together by hand
		barriers: middles.map((aside, i) => {
			const {x, z, heading} = at(i % 2 ? 0.5 : 0, aside);

			// whoever drives on that side comes towards it
			return {x, z, heading: aside < 0 ? heading + Math.PI : heading, length: BarrierDeep, width: BarrierWide};
		}),
		cones: [[-7, inner - 0.9], [-4.5, inner - 0.4], [-2.2, inner - 0.1], [2.4, inner - 0.1], [4.8, inner - 0.5]].map(([ahead, aside]) => at(ahead, aside)),
		guards: [at(0.9, half + 0.55), at(1.5, inner - 0.9)].map(({x, z, heading}) => ({x, z, heading: heading + Math.PI})),
		gap: at(0, (inner + half) / 2), gapWidth: half - inner
	};
}

/**
 * The same place for the same town. Null as long as its roads have not come, or where there is no road for it
 * @param shop the one nearest to home
 */
export function planRoadblock(roads: readonly RoadLine[], shop: {x: number; z: number}, home: {x: number; z: number}, scale: number, {roadblock}: TownNumbers): Roadblock | null {
	const street = findStreet(roads, shop.x, shop.z, scale, 60, roadblock.fromShop + FromEnd + 1, LeastHalf);

	if (!street) {
		return null;
	}

	const away = (s: number): number => {
		const {x, z} = placeOn(street, s);

		return Math.hypot(x - home.x, z - home.z);
	};
	const [found] = [1, -1]
		.map(side => {
			const room = (side === 1 ? street.length - street.at : street.at) - FromEnd;

			return {side, s: street.at + side * Math.min(roadblock.fromShop, room), room};
		})
		.filter(({room}) => room >= Math.min(20, roadblock.fromShop))
		.sort((a, b) => away(a.s) - away(b.s));

	// whoever comes from home goes through on the right
	return found ? buildRoadblock(street, found.s, found.side === -1) : null;
}

const isPlace = (value: any): boolean => ['x', 'z', 'heading'].every(key => Number.isFinite(value?.[key]));

/** What a save says, or null */
export function readRoadblock(value: any): Roadblock | null {
	return value && ['barriers', 'cones', 'guards'].every(key => Array.isArray(value[key]) && value[key].length < 12 && value[key].every(isPlace)) &&
		value.barriers.every(({length, width}: any) => length > 0 && width > 0) && isPlace(value.gap) && value.gapWidth > 0 ? {
			barriers: value.barriers, cones: value.cones, guards: value.guards, gap: value.gap, gapWidth: value.gapWidth
		} : null;
}
