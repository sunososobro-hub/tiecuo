// Who treads on the ground, where and when (#1337): feet as the walking motion puts them down, and wheels that have rolled on.
// What is made of it is three/groundMarks.ts's business. Places in map units, widths and lengths too

export interface Tread {
	x: number;
	z: number;
	/** Height of the sole or of the tyre: what treads on a floor or a bridge leaves nothing on the land below */
	y: number;
	width: number;
	/** Of a foot, along `yaw` (atan2(dx, dz)) */
	length?: number;
	yaw?: number;
	/** Of a wheel: where it was the last time, for one line without gaps */
	from?: [number, number];
	/** 1 for somebody who walks */
	press: number;
}

/** Of a shoe, meters: a sole and a heel, `ahead` of its middle. The place a foot of the motion stands on is its heel or its ball: from there to the middle */
const Shoe = {parts: [{width: 0.115, length: 0.19, ahead: 0.055}, {width: 0.085, length: 0.11, ahead: -0.1}], fromHeel: 0.12, fromBall: -0.08};
/** Runners tread harder: at so many meters a second by so much */
const RunSpeed = 6, RunPress = 0.5;
/** Through one's own eyes there are no feet: so far to the side and before the middle of the body one comes down */
const Aside = 0.1, Ahead = 0.3;
/** A wheel that has rolled less, meters, waits: a car that stands or creeps does not write a picture in every frame */
const LeastRoll = 0.3;
/** More than that between two frames is a jump to another place */
const MostRoll = 8;

/** One shoe. x, z: its middle, yaw: where its toes point */
function getSole({x, z, y}: {x: number; z: number; y: number}, yaw: number, speed: number, scale: number): Tread[] {
	return Shoe.parts.map(({width, length, ahead}) => ({
		x: x + Math.sin(yaw) * ahead * scale, z: z + Math.cos(yaw) * ahead * scale, y,
		width: width * scale, length: length * scale, yaw, press: 1 + Math.min(1, speed / RunSpeed) * RunPress
	}));
}

/** Remembers which feet were on the ground. A foot that comes down is told once */
export class FeetWatch {
	private readonly down: WeakMap<object, boolean[]> = new WeakMap();

	public look(men: Iterable<PartmoorMan>, at: {x: number; z: number}, reach: number): Tread[] {
		const treads: Tread[] = [];

		for (const man of men) {
			const before = this.down.get(man);
			const now = man.feet?.map(({down}) => down) ?? [];

			this.down.set(man, now);

			// somebody who has just come into the picture stands already
			if (!before || Math.hypot(man.x - at.x, man.z - at.z) > reach) {
				continue;
			}

			now.forEach((isDown, i) => {
				if (!isDown || before[i]) {
					return;
				}

				const {x, z, turn, sole} = man.feet[i];
				const forward = sole === 0 ? Shoe.fromHeel : Shoe.fromBall;

				treads.push(...getSole({
					x: (x + Math.sin(turn) * forward) * man.scale, z: (z + Math.cos(turn) * forward) * man.scale, y: man.y
				}, turn, man.speed ?? 0, man.scale));
			});
		}

		return treads;
	}
}

/** The steps of the player who sees no body of their own: left and right in turns, at each footfall that is heard */
export class OwnSteps {
	private side: 1 | -1 = 1;
	private last: {x: number; z: number} = null;
	private way: number = 0;

	/** Call it in every frame: the way one goes is found from the places */
	public look({x, z, y}: {x: number; z: number; y: number}, isFootfall: boolean, seconds: number, scale: number): Tread[] {
		const moved = this.last ? Math.hypot(x - this.last.x, z - this.last.z) : 0;

		if (moved > 1e-4 * scale) {
			this.way = Math.atan2(x - this.last.x, z - this.last.z);
		}

		this.last = {x, z};

		if (!isFootfall || moved > MostRoll * scale) {
			return [];
		}

		this.side = this.side === 1 ? -1 : 1;

		const [sin, cos] = [Math.sin(this.way), Math.cos(this.way)];
		const [ahead, aside] = [Ahead * scale, Aside * scale * this.side];

		return getSole(
			{x: x + sin * ahead + cos * aside, z: z + cos * ahead - sin * aside, y}, this.way, seconds > 0 ? moved / scale / seconds : 0, scale
		);
	}

	public forget(): void {
		this.last = null;
	}
}

export interface Rolling {
	/** Stays the same object for the same vehicle */
	who: object;
	x: number;
	z: number;
	y: number;
	/** 0 faces +z and turns towards +x */
	heading: number;
	scale: number;
	/** From the middle of the vehicle, meters */
	wheels: {left: number; ahead: number; width: number}[];
}

/** Every wheel draws one line, in pieces */
export class WheelWatch {
	private last: Map<object, [number, number][]> = new Map();

	public look(vehicles: Iterable<Rolling>, at: {x: number; z: number}, reach: number): Tread[] {
		const treads: Tread[] = [];
		const last: typeof this.last = new Map();

		for (const {who, x, z, y, heading, scale, wheels} of vehicles) {
			if (Math.hypot(x - at.x, z - at.z) > reach) {
				continue;
			}

			const [sin, cos] = [Math.sin(heading) * scale, Math.cos(heading) * scale];
			const places = wheels.map(({left, ahead}): [number, number] => [x + sin * ahead + cos * left, z + cos * ahead - sin * left]);
			const before = this.last.get(who);
			const rolled = before ? Math.max(...places.map(([px, pz], i) => Math.hypot(px - before[i][0], pz - before[i][1]))) : Infinity;

			if (rolled < LeastRoll * scale) {
				last.set(who, before);
				continue;
			}

			last.set(who, places);

			if (rolled < MostRoll * scale) {
				places.forEach(([px, pz], i) => treads.push({x: px, z: pz, y, from: before[i], width: wheels[i].width * scale, press: 1}));
			}
		}

		this.last = last;

		return treads;
	}
}
