// Above the woods (#1292): where snow lies in which month and where the trees give way to rock. The numbers are `highGround`
// in src/resources/config.json, docs/tuning.md says what they are and where they come from
import * as all from "~/resources/config.json";
import MathUtils from "~/lib/math/MathUtils";
import type {SnowRules} from "../../../mapmoor/snow";

const config = (all as unknown as {highGround: {month: number; regions: Record<"taiwan" | "fuji", HighGround>}}).highGround;

export interface HighGround {
	/** For each month from January on: meters above the sea from which there is snow, null for none */
	snowLine: (number | null)[];
	/** That many meters higher the ground is covered */
	snowEdge: number;
	/** Share the wind takes from a sharp ridge, and the rise per meter at which snow begins to slide off and at which none is left. Left out: mapmoor's own */
	blown?: number;
	steep?: [number, number];
	/** Where the sun stands at noon, degrees clockwise from north: that side has less */
	sun: number;
	/** Meters above the sea where the woods end: from there on rock shows, and from there on there is nothing else */
	rock: [from: number, full: number];
	/** A summit the patterns are counted from, so that they stay where they are. Latitude and longitude */
	summit: [lat: number, lon: number];
}

export const Regions: Record<'taiwan' | 'fuji', HighGround> = config.regions;

/** North of this lies Japan. Mercator meters */
const JapanFrom = MathUtils.degrees2meters(30, 130).x;

/** @param x Mercator meters to the north */
export const getHighGround = (x: number): HighGround => x > JapanFrom ? Regions.fuji : Regions.taiwan;

/** 1 to 12, of a calendar in Taiwan. `?month=1` in the address comes first, then a month fixed in the config, then the date of the map's clock */
export function getMonth(time: number, search: string = '', fixed: number = config.month): number {
	const asked = Number(new URLSearchParams(search).get('month'));

	return [asked, fixed].find(month => Number.isInteger(month) && month >= 1 && month <= 12) ?? new Date(time + 8 * 3600e3).getUTCMonth() + 1;
}

/** As mapmoor's `createSnowMap` asks for them; null without snow in that month */
export function getSnowRules({snowLine, snowEdge, sun, blown, steep}: HighGround, month: number): SnowRules | null {
	const line = snowLine[month - 1] ?? null;

	return line === null ? null : {line, edge: snowEdge, sun, blown, steep};
}
