import type {HardKind} from "~/lib/scenery/hardShore";

// Which of the waves that come ashore is heard, and how it sounds (#1400). Waves come one after the other all along a shore: one sound for
// each that is heard at all, and never two at a time, or it is a noise. Playing it is app/controls/WalkSounds.ts

/** Where the water struck, meters or map units, and how loud it is there, 0 to 1 */
export interface WaveHit {
	x: number;
	z: number;
	loud: number;
	on: HardKind | 'beach';
}

export interface WaveSoundRules {
	/** The least loud that is heard, 0 to 1 */
	least: number;
	/** Seconds from one to the next */
	gap: number;
	/** From here on a wave on a beach is heard to break and not only to run up, 0 to 1 */
	breaks: number;
	/** How far away it counts half */
	near: number;
	/** Around the one that was heard no other is, for so long: it is the same wave, which goes on along the shore */
	same: {reach: number; seconds: number};
	/** So many seconds after it came the water runs back, which is so loud */
	back: {after: number; loud: number};
}

export interface WaveSound {
	name: string;
	x: number;
	z: number;
	loud: number;
}

const Strikes: Record<HardKind, string> = {wall: 'sea_hit_seawall', rock: 'sea_hit_cliff', armour: 'sea_burst_tetrapods'};
const Backs: Record<WaveHit['on'], string> = {beach: 'beach_backwash', rock: 'sea_drain_rocks', armour: 'sea_drain_rocks', wall: null};

/** Call every frame with what struck since the last one, and from where it is heard: the sound to play now, or null */
export function createWaveSounds({least, gap, breaks, near, same, back}: WaveSoundRules):
	(seconds: number, hits: WaveHit[], ear: {x: number; z: number}) => WaveSound | null {
	let sinceLast = Infinity;
	let last: WaveHit = null;
	let running: {hit: WaveHit; wait: number} = null;

	return (seconds, hits, ear) => {
		sinceLast += seconds;

		if (running) {
			running.wait -= seconds;
		}

		if (sinceLast < gap) {
			return null;
		}

		const share = ({x, z, loud}: WaveHit): number => loud / (1 + Math.hypot(x - ear.x, z - ear.z) / near);
		const isSame = ({x, z}: WaveHit): boolean => last !== null && sinceLast < same.seconds && Math.hypot(x - last.x, z - last.z) < same.reach;
		const [hit] = hits.filter(one => one.loud > least && !isSame(one)).sort((a, b) => share(b) - share(a));

		if (hit) {
			sinceLast = 0;
			last = hit;
			running = Backs[hit.on] ? {hit, wait: back.after} : null;

			return {name: hit.on === 'beach' ? hit.loud < breaks ? 'beach_surf_rush' : 'beach_wave_curl' : Strikes[hit.on], x: hit.x, z: hit.z, loud: hit.loud};
		}

		if (running && running.wait <= 0) {
			const {hit: {x, z, loud, on}} = running;

			running = null;
			sinceLast = 0;

			return {name: Backs[on], x, z, loud: loud * back.loud};
		}

		return null;
	};
}
