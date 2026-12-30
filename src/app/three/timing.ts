import PerfRecord from "~/lib/perf/perfRecord";
import {GameName} from "../title";
import {getLimit, smooth} from "../smoothRate";

let quality = '';
let describe: () => string[] = () => [];
let describeMore: () => string[] = () => [];

/** Always on (#603). What a frame spends its time on, by name: docs/engine-three.md */
const timing = new PerfRecord({
	title: GameName,
	stateNames: ['動作', '日夜', '地圖', '活動殭屍數', '畫質'],
	states: (): string[] => [...describe(), quality || '還沒定'],
	extra: (): string[] => describeMore(),
	limit: getLimit,
	limitNote: (): string => smooth.note
});

export default timing;

/** Runs the work and counts its time under this name. Inside another one it is taken off the outer one */
export function measure<T>(name: string, work: () => T): T {
	return timing.part(name, work);
}

/** Something that happens now and then, such as a tile that was built */
export function countEvent(name: string): void {
	timing.event(name);
}

export function setTimingQuality(value: string): void {
	quality = value;
}

/** @param states what is going on, in the order of `stateNames`, without the quality
 * @param more lines for the top of the record */
export function describeTiming(states: () => string[], more: () => string[]): void {
	describe = states;
	describeMore = more;
}
