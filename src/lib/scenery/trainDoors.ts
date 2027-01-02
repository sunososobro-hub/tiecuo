// The doors of the scenery train (#1327): one side of all cars at a time, the one at the platform. Numbers only, in seconds

/** When the leaves begin to move and when they stand still, from the word to open or to close: as in the two sounds of the library
 * (`rail_door_open`, `rail_door_close`, which beeps first) */
const Opening = [0.2, 1.5];
const Closing = [1.1, 2.4];
/** From the word to close to where the train may go */
export const ClosedAfter = 2.6;
/** Share of the way in which the leaves come out of the wall, before they slide along it */
const Out = 0.12;

export type DoorSide = 1 | -1;

export default class TrainDoors {
	/** The side they are open on, 1 the left one of the line; null while all are shut */
	public side: DoorSide | null = null;
	/** 0 shut, 1 wide open */
	public open: number = 0;
	private isOpening: boolean = false;
	private clock: number = 0;
	/** Counts up with every word to open and to close, for who makes the sounds */
	public opened: number = 0;
	public closed: number = 0;

	/** One frame. `at`: the side to be open on, null to be shut */
	public step(at: DoorSide | null, seconds: number): void {
		const isWanted = at !== null && (this.side === null || this.side === at);

		if (isWanted && !this.isOpening) {
			this.isOpening = true;
			this.side = at;
			this.clock = Opening[0] + this.open * (Opening[1] - Opening[0]) - (this.open ? 0 : Opening[0]);
			this.opened++;
		} else if (!isWanted && this.isOpening) {
			this.isOpening = false;
			this.clock = 0;
			this.closed++;
		}

		if (this.side === null) {
			return;
		}

		this.clock += seconds;
		const [from, to] = this.isOpening ? Opening : Closing;
		const share = Math.max(0, Math.min(1, (this.clock - from) / (to - from)));
		const gone = share * share * (3 - 2 * share);

		this.open = this.isOpening ? Math.max(this.open, gone) : Math.min(this.open, 1 - gone);

		if (!this.isOpening && this.clock >= ClosedAfter) {
			this.open = 0;
			this.side = null;
		}
	}

	public get isShut(): boolean {
		return this.side === null;
	}

	/** Shares of the two ways a leaf goes: out of the wall, and along it */
	public get leaf(): {out: number; along: number} {
		return {out: Math.min(1, this.open / Out), along: Math.max(0, (this.open - Out) / (1 - Out))};
	}
}
