import '../../../partmoor/timing.js';

let label = '';

/** Counts only with `?fps` on the address. What a frame spends its time on, by name: docs/engine-three.md */
const timing = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fps') ?
	Partmoor.createTiming({title: '鐵皮末日', label: () => label}) :
	null;

export default timing;

/** Runs the work and counts its time under this name. Inside another one it counts for the outer one */
export function measure<T>(name: string, work: () => T): T {
	return timing ? timing.part(name, work) : work();
}

/** What is going on, for the record: its numbers are kept apart for each */
export function setTimingLabel(value: string): void {
	label = value;
}
