// The songs of the KTV room (#1480): the words of a search, and the list of what is to be sung. functions/api/ktv.js reads the first half too

export interface Song {
	/** Of YouTube */
	id: string;
	title: string;
	channel: string;
	seconds: number;
}

const MostLetters = 40;

/** The same words in the same form, so that they are looked for once. Empty when nothing is left to look for */
export const cleanQuery = (text: string): string => (
	text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().slice(0, MostLetters).trim()
);

/** `PT4M5S` as seconds; 0 for what has no length */
export function parseSeconds(duration: string): number {
	const [, days = 0, hours = 0, minutes = 0, seconds = 0] = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration ?? '') ?? [];

	return Number(days) * 86400 + Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

export const writeSeconds = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** What is sung, and what comes after it */
export class SongList {
	public now: Song | null = null;
	public readonly next: Song[] = [];

	public constructor(private readonly most: number) {}

	/** Sung at once when nothing is. Once in the list is enough */
	public add(song: Song): 'now' | 'next' | 'there' | 'full' {
		if (!this.now) {
			this.now = song;
			return 'now';
		}

		if (this.now.id === song.id || this.next.some(({id}) => id === song.id)) {
			return 'there';
		}

		if (this.next.length >= this.most) {
			return 'full';
		}

		this.next.push(song);
		return 'next';
	}

	/** The one that is sung is over, or nobody wants it */
	public skip(): Song | null {
		this.now = this.next.shift() ?? null;
		return this.now;
	}

	public remove(id: string): void {
		const index = this.next.findIndex(song => song.id === id);

		if (index >= 0) {
			this.next.splice(index, 1);
		}
	}

	/** To be the next one */
	public raise(id: string): void {
		const index = this.next.findIndex(song => song.id === id);

		if (index > 0) {
			this.next.unshift(...this.next.splice(index, 1));
		}
	}
}
