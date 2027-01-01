/** Vertices of one page: 7 MB. A tile has up to a few hundred thousand on the ground */
const PageSize = 2 ** 18;
const FirstPageSize = 2 ** 16;
/** On a phone. Of the pages above more than half was never used next to Taipei 101: 370 of 630 MB, and the graphics card holds them again (#593) */
const SmallPageSize = 2 ** 16;
const SmallFirstPageSize = 2 ** 12;

/** How many vertices the next page has room for. @param has room of the pages so far @param count what has to fit in */
export function getPageSize(has: number, count: number, isSmall: boolean): number {
	return Math.max(count, isSmall ?
		// twice the room each time, up to a point: most kinds of ground have little of it
		Math.min(SmallPageSize, Math.max(SmallFirstPageSize, has)) :
		// a computer too: jumping straight to the full page, a little more than the first one held cost 6 MB more (#1219)
		Math.min(PageSize, Math.max(FirstPageSize, has)));
}

interface Gap {
	start: number;
	count: number;
}

/** Places in a row of vertices, given out and taken back */
export default class Places {
	/** Everything from here on has never been used */
	public end: number = 0;
	private readonly gaps: Gap[] = [];

	public constructor(public readonly size: number) {
	}

	/** Where they start, -1 when there is no room */
	public take(count: number): number {
		const index = this.gaps.findIndex(gap => gap.count >= count);

		if (index >= 0) {
			const gap = this.gaps[index];
			const {start} = gap;

			gap.start += count;
			gap.count -= count;

			if (gap.count === 0) {
				this.gaps.splice(index, 1);
			}

			return start;
		}

		if (this.end + count > this.size) {
			return -1;
		}

		this.end += count;

		return this.end - count;
	}

	public giveBack(start: number, count: number): void {
		let index = this.gaps.findIndex(gap => gap.start > start);

		index = index < 0 ? this.gaps.length : index;
		this.gaps.splice(index, 0, {start, count});

		// neighbours become one
		for (const i of [index, index - 1]) {
			const [gap, next] = [this.gaps[i], this.gaps[i + 1]];

			if (gap && next && gap.start + gap.count === next.start) {
				gap.count += next.count;
				this.gaps.splice(i + 1, 1);
			}
		}

		const last = this.gaps[this.gaps.length - 1];

		if (last.start + last.count === this.end) {
			this.end = last.start;
			this.gaps.pop();
		}
	}
}
