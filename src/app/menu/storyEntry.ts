// The way into the survival story (#1148, W7): behind the cover the street is not only built but looked at once on all four sides, so that
// nothing of it is made before the eyes of the player. Then as much of what lies farther off as there is patience for; the rest comes
// one tile after the other. The home page does as much for the other games, whose town is built behind it. Numbers only, no page.
// Only this story has it: every other game goes in as before.

/** Metres: this far on all sides, and only then the distance */
export const NearMeters = 1200;
const Quarters = 4;
/** The same side is looked at for so many frames, and until nothing has been left to build for so long */
const LeastFrames = 10;
const SettleMs = 250;
/** 估：one side is given up after this, and the whole of it after that: a slow net does not keep anybody out */
const SideMs = 5000;
const MostMs = 20000;

export class LookRound {
	private side: number = 0;
	private frames: number = 0;
	private began: number = null;
	private since: number = null;
	private quiet: number = null;

	/** Behind the cover there is nobody to keep a steady pace for: tiles taken in at once in a frame, and milliseconds of building in it */
	public static readonly AtOnce = 3;
	public static readonly WorkMs = 24;

	/** All sides have been looked at: now the distance */
	public get isFar(): boolean {
		return this.side >= Quarters;
	}

	public get isDone(): boolean {
		return this.side > Quarters;
	}

	/** Once in every frame, when the street is there. True: turn by a quarter now. Four of them are a whole turn */
	public step(now: number, isIdle: boolean): boolean {
		if (this.isDone) {
			return false;
		}

		this.began ??= now;
		this.since ??= now;
		this.quiet = isIdle ? this.quiet ?? now : null;
		this.frames++;

		const isSeen = this.frames >= LeastFrames && this.quiet !== null && now - this.quiet >= SettleMs;

		if (!isSeen && (this.isFar || now - this.since < SideMs) && now - this.began < MostMs) {
			return false;
		}

		const isTurn = !this.isFar;
		this.side++;
		this.frames = 0;
		this.since = now;
		this.quiet = null;

		return isTurn;
	}
}

/** 估：so long between two far tiles, and a tile that has come waits at most so long until the one before is in the picture */
const FarEvery = 300;
const HeldMs = 900;
/** Metres: nobody waits for what is nearer */
const FreeMeters = 900;

/** When tiles are asked for and taken in after that */
export class TilePace {
	private asked: number = -Infinity;
	private came: number = null;

	/** May the next one in line be asked for? `distance` from the camera to it, metres */
	public mayAsk(now: number, distance: number): boolean {
		if (distance > FreeMeters && now - this.asked < FarEvery) {
			return false;
		}

		this.asked = now;

		return true;
	}

	/** May one that has come be taken in, while others are still being built? Asked in every frame in which there is one */
	public mayTake(now: number, isBusy: boolean): boolean {
		this.came ??= now;

		if (isBusy && now - this.came < HeldMs) {
			return false;
		}

		this.came = null;

		return true;
	}
}
