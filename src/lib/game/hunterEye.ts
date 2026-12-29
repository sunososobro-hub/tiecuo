// The hunter's eye of the first of the dead (#811): for a few seconds the steps of the living near by light up, the newer
// the brighter, and one smells which way they are, indoors too. Pure numbers: no drawing. Every number is 估.
// 自己寫 hunterEye：partmoor 沒有足跡、技能冷卻的零件；只有這個模式用

/** Metres and seconds */
export const Eye = {
	active: 7,
	/** From the end of one look to the next */
	cooldown: 18,
	/** Prints and people farther than this are not shown */
	near: 45,
	step: 0.7,
	/** A print is gone after so long */
	life: 30,
	/** Farther than this in one step is no walking: into a wardrobe, back into the numbers of the island */
	jump: 4,
	most: 400,
	scents: 8
};

interface Point {
	x: number;
	z: number;
}

export interface Print extends Point {
	/** atan2(dx, dz) */
	heading: number;
	/** -1 the left foot, 1 the right */
	side: number;
	born: number;
}

export interface HunterEye {
	time: number;
	/** Seconds the look still lasts, and until the next one may begin */
	left: number;
	wait: number;
	prints: Print[];
	/** Where each of the living left the last print */
	last: WeakMap<Point, {x: number; z: number; side: number}>;
}

export const createHunterEye = (): HunterEye => ({time: 0, left: 0, wait: 0, prints: [], last: new WeakMap()});

export function openEye(eye: HunterEye): boolean {
	if (eye.wait > 0) {
		return false;
	}

	eye.left = Eye.active;
	eye.wait = Eye.active + Eye.cooldown;

	return true;
}

/** One step of time: whoever of the living has walked on leaves a print, open eye or not */
export function updateEye(eye: HunterEye, walking: readonly Point[], scale: number, seconds: number): void {
	eye.time += seconds;
	eye.left = Math.max(0, eye.left - seconds);
	eye.wait = Math.max(0, eye.wait - seconds);

	for (const one of walking) {
		const last = eye.last.get(one);

		if (!last) {
			eye.last.set(one, {x: one.x, z: one.z, side: 1});
			continue;
		}

		const dx = one.x - last.x, dz = one.z - last.z;
		const far = Math.hypot(dx, dz) / scale;

		if (far < Eye.step) {
			continue;
		}

		if (far <= Eye.jump) {
			last.side = -last.side;
			eye.prints.push({x: one.x, z: one.z, heading: Math.atan2(dx, dz), side: last.side, born: eye.time});
		}

		last.x = one.x;
		last.z = one.z;
	}

	const gone = eye.prints.findIndex(print => eye.time - print.born < Eye.life);
	eye.prints.splice(0, gone < 0 ? eye.prints.length : Math.max(gone, eye.prints.length - Eye.most));
}

/** What the open eye sees: the prints near by, `fresh` 1 for new to 0 for gone */
export const seenPrints = (eye: HunterEye, me: Point, scale: number): (Print & {fresh: number})[] => (
	eye.left > 0 ? eye.prints.filter(print => Math.hypot(print.x - me.x, print.z - me.z) <= Eye.near * scale)
		.map(print => ({...print, fresh: Math.max(0, 1 - (eye.time - print.born) / Eye.life)})) : []
);

/** Whom the open eye smells, the nearest first */
export const smelled = <T extends Point>(eye: HunterEye, living: readonly T[], me: Point, scale: number): T[] => {
	const far = (one: Point): number => Math.hypot(one.x - me.x, one.z - me.z);

	return eye.left > 0 ? living.filter(one => far(one) <= Eye.near * scale).sort((a, b) => far(a) - far(b)).slice(0, Eye.scents) : [];
};

/** What the button says */
export const eyeLabel = (eye: HunterEye): string => (
	eye.left > 0 ? `亮 ${Math.ceil(eye.left)}` : eye.wait > 0 ? `冷卻 ${Math.ceil(eye.wait)}` : '獵人眼'
);
