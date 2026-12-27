// What the dead are heard doing (#478): which sound, where, and how many at once. Pure numbers, no sound card.
// The names are those of street/sounds.js. Every number is 估.
import {BitePause, Dead} from "./dead";

/** Farther than this nothing is heard, metres */
export const HearRange = 40;
/** How many may sound at once; a bite or a fall may take one more */
export const MaxVoices = 3;
const UrgentVoices = 4;

/** How long each lasts, seconds */
const Seconds: Record<string, number> = {
	groan: 1.4, moan: 1.6, growl_raspy: 1.4, gurgle: 1.5, screech: 2, chew: 1.5, death_rattle: 1.2, body_drop: .6, body_drop_concrete: 1,
	shuffle: 1.7, horde: 1.3, zombie_snarl: .8, zombie_fall: .9
};

/** Between two that are not urgent, seconds */
const Gap = .3;
const AlertPause = 3.5;
const AlertAgain = 10;
const HordeSize = 6;
const HordeWithin = 18;

export interface VoiceCall {
	name: string;
	/** Map units */
	x: number;
	z: number;
	volume: number;
	/** Teeth have just closed here */
	isBite?: boolean;
}

export interface Hearing {
	herd: Dead[];
	/** Map units */
	me: {x: number; z: number};
	/** Map units per metre */
	scale: number;
	seconds: number;
	/** The player lies dead: they eat */
	isDown?: boolean;
	/** A lit window draws them: walking to it is no reason to scream */
	light?: {x: number; z: number} | null;
}

interface Queued extends VoiceCall {
	due: number;
	urgent: boolean;
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function createDeadVoices(random: () => number = Math.random) {
	const seen: WeakMap<Dead, {hadGoal: boolean; wait: number; alerted: number}> = new WeakMap();
	let queue: Queued[] = [];
	let playing: number[] = [];
	let time = 0;
	let started = -Gap;
	let alert = 0;
	let idle = 2;
	let shuffle = 3;
	let horde = 4;
	let feed = 0;

	const between = (from: number, to: number): number => from + random() * (to - from);
	const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];
	const add = (name: string, at: {x: number; z: number}, urgent: boolean, after = 0, volume = 1, isBite = false): void => {
		queue.push({name, x: at.x, z: at.z, volume, urgent, due: time + after, ...(isBite ? {isBite} : {})});
	};

	return {
		/** One went down here */
		felled(dead: {x: number; z: number}): void {
			add('zombie_fall', dead, true);
			add('death_rattle', dead, true);
			add('body_drop_concrete', dead, true, .45);
		},
		/** One was hit and still stands */
		struck(dead: {x: number; z: number}): void {
			if (random() < .5) {
				add('gurgle', dead, false, .15);
			}
		},
		/** How many sound now */
		get count(): number {
			return playing.length;
		},
		/** @returns what starts sounding now */
		update({herd, me, scale, seconds, isDown, light}: Hearing): VoiceCall[] {
			time += seconds;
			const metres = (dead: Dead): number => Math.hypot(dead.x - me.x, dead.z - me.z) / scale;
			const near = herd.filter(dead => metres(dead) <= HearRange).sort((a, b) => metres(a) - metres(b));

			for (const dead of near) {
				const before = seen.get(dead);
				const now = {hadGoal: !!dead.goal, wait: dead.wait, alerted: before?.alerted ?? -AlertAgain};
				seen.set(dead, now);

				if (!before) {
					continue;
				}

				// a blow holds one back for less than a bite does
				if (dead.wait > before.wait && dead.wait > BitePause * .8) {
					add(pick(['zombie_snarl', 'growl_raspy']), dead, true, 0, 1, true);
					add('chew', dead, true, .9);
				} else if (now.hadGoal && !before.hadGoal && time >= alert && time - now.alerted >= AlertAgain &&
					!(light && Math.hypot(dead.goal.x - light.x, dead.goal.z - light.z) < scale)) {
					add(metres(dead) > 8 && random() < .5 ? 'screech' : pick(['zombie_snarl', 'growl_raspy']), dead, false);
					now.alerted = time;
					alert = time + AlertPause;
				}
			}

			if (isDown && time >= feed) {
				const eater = near.find(dead => !dead.walking && metres(dead) < 2);

				if (eater) {
					add('chew', eater, false);
					feed = time + between(2, 3.5);
				}
			}

			if (time >= horde) {
				const crowd = near.filter(dead => metres(dead) <= HordeWithin);

				if (crowd.length >= HordeSize) {
					add('horde', {
						x: crowd.reduce((sum, dead) => sum + dead.x, 0) / crowd.length,
						z: crowd.reduce((sum, dead) => sum + dead.z, 0) / crowd.length
					}, false);
				}

				horde = time + between(6, 10);
			}

			if (time >= idle) {
				if (near.length) {
					const dead = pick(near);
					add(dead.goal ? pick(['moan', 'growl_raspy']) : pick(['groan', 'moan']), dead, false, 0, dead.goal ? 1 : .7);
				}

				idle = time + between(3, 8);
			}

			if (time >= shuffle) {
				const walker = near.find(dead => dead.walking && metres(dead) < 8);

				if (walker) {
					add('shuffle', walker, false);
				}

				shuffle = time + between(5, 9);
			}

			playing = playing.filter(end => end > time);
			const calls: VoiceCall[] = [];
			const due = queue.filter(one => one.due <= time).sort((a, b) => Number(b.urgent) - Number(a.urgent));
			queue = queue.filter(one => one.due > time);

			// what has no room is dropped, not saved up: a late groan would come from where nobody is
			for (const {due: _, urgent, ...call} of due) {
				if (playing.length >= (urgent ? UrgentVoices : MaxVoices) || !urgent && time - started < Gap) {
					continue;
				}

				playing.push(time + Seconds[call.name]);
				started = time;
				calls.push(call);
			}

			return calls;
		}
	};
}
