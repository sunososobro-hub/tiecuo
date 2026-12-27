// The clock of a radio station: it plays on whether anyone listens or not, so whoever turns it on hears the middle of a song.
// Nothing in here knows about this game: it could go into partmoor as it is.
// 自己寫 電台：partmoor 的 `sound` 只放整個載好的短音檔，沒有串流長歌，也沒有一直走的節目表

import '../../../partmoor/random.js';

export interface Track {
	seconds: number;
}

export interface OnAir<T extends Track> {
	song: T;
	/** Seconds of it that are over */
	offset: number;
}

export interface Radio<T extends Track> {
	/** What is on at that time, in seconds of any clock that only goes forward */
	at(now: number): OnAir<T>;
	/** Ends the song that is on: the next one begins now. For a file that cannot be had, or that ended early */
	skip(now: number): void;
}

/** The songs of one round in the order they come: each once, and never the last one of the round before first */
export function roundOrder(count: number, round: number, seed: number | string): number[] {
	const shuffled = (which: number): number[] =>
		Partmoor.createRandom(`${seed}/${which}`).shuffle(Array.from({length: count}, (_, i) => i));
	const order = shuffled(round);

	// only the first two can change places, so the last of a round is known without the rounds before it
	if (count > 2 && order[0] === shuffled(round - 1)[count - 1]) {
		[order[0], order[1]] = [order[1], order[0]];
	}

	return order;
}

export function createRadio<T extends Track>(songs: T[], seed: number | string): Radio<T> {
	const total = songs.reduce((sum, song) => sum + song.seconds, 0);
	/** Seconds the station is ahead of the clock, from skipped songs */
	let ahead = 0;

	const at = (now: number): OnAir<T> => {
		const time = now + ahead;
		const round = Math.floor(time / total);
		let offset = time - round * total;
		const order = roundOrder(songs.length, round, seed);

		for (const index of order) {
			if (offset < songs[index].seconds) {
				return {song: songs[index], offset};
			}

			offset -= songs[index].seconds;
		}

		// what rounding leaves over at the very end
		const song = songs[order[order.length - 1]];

		return {song, offset: song.seconds};
	};

	return {
		at,
		skip: (now): void => {
			const {song, offset} = at(now);
			// a hair more, so that rounding does not leave the end of the old song
			ahead += song.seconds - offset + 1e-3;
		}
	};
}

/** What the player chose, kept on this machine */
export interface RadioChoice {
	isOn: boolean;
	/** Where the volume knob stands, 0 to 1 */
	knob: number;
}

/** Below the top, so that it can also be turned up (#597) */
export const DefaultRadioChoice: RadioChoice = {isOn: true, knob: 0.75};

/** What a song is multiplied with: squared, so that every step of the knob sounds like the same step */
export const getRadioGain = (knob: number): number => knob * knob;

/** Until #597 the top of the knob was this, and it was kept as `volume` */
const OldTop = 0.22;

/** Whatever was kept, made whole: an unreadable one is as if nothing was kept */
export function readRadioChoice(kept: string | null): RadioChoice {
	try {
		const {isOn, knob, volume} = JSON.parse(kept) ?? {};
		const isIn = (value: unknown): boolean => typeof value === 'number' && value >= 0 && value <= 1;

		return {
			isOn: typeof isOn === 'boolean' ? isOn : DefaultRadioChoice.isOn,
			knob: isIn(knob) ? knob :
				// whoever had turned it down hears it as loud as before; at the old top nobody had touched it
				isIn(volume) && volume < 1 ? Math.sqrt(volume * OldTop) : DefaultRadioChoice.knob
		};
	} catch (e) {
		return {...DefaultRadioChoice};
	}
}

/** The stops of the one button in the car: quiet, as it comes, loud */
const Stops = [0.45, DefaultRadioChoice.knob, 1];

/** One press louder, and from the top back to quiet */
export const nextStop = (knob: number): number => Stops.find(stop => stop > knob + 0.01) ?? Stops[0];
