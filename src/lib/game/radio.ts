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
	/** 0 to 1 */
	volume: number;
}

export const DefaultRadioChoice: RadioChoice = {isOn: true, volume: 1};

/** Whatever was kept, made whole: an unreadable one is as if nothing was kept */
export function readRadioChoice(kept: string | null): RadioChoice {
	try {
		const {isOn, volume} = JSON.parse(kept) ?? {};

		return {
			isOn: typeof isOn === 'boolean' ? isOn : DefaultRadioChoice.isOn,
			volume: volume >= 0 && volume <= 1 ? Number(volume) : DefaultRadioChoice.volume
		};
	} catch (e) {
		return {...DefaultRadioChoice};
	}
}
