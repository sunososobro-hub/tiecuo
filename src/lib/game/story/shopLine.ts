// The people before a shop in the survival story (#1148, W3): a line that moves up, those who come out with both hands full,
// and two who quarrel. Who stands where, no drawing. Metres are times `scale`.
// 自己寫 排隊：partmoor 的 crowd、horde 是走動和圍上來，沒有排隊
import {pickLook} from "./looks";

export interface Spot {
	x: number;
	z: number;
}

/** Shaped as a walker of the crowd, so that it is drawn the same way */
export interface LinePerson extends Spot {
	id: string;
	/** Which body: set by whoever draws it */
	look: number;
	heading: number;
	walking: boolean;
	phase: number;
	/** Waits in the line, pushes in from the side, has gone in at the door, or goes home */
	role: 'waits' | 'cuts' | 'enters' | 'leaves';
	hasBags: boolean;
	/** The next point of its way, for one who leaves */
	next: number;
}

export interface LinePlan {
	door: Spot;
	/** From the door outward */
	spots: Spot[];
	/** Beside the second one in the line, where somebody pushes in; null when there is no room */
	aside: Spot | null;
	/** The way of those who come out; its end is far off */
	way: Spot[];
	scale: number;
}

/** What is asked of a line in this frame */
export interface LineWish {
	/** How many in all, those who leave included */
	people: number;
	/** There still is something to buy: people come out with it */
	isSelling: boolean;
	isQuarrel: boolean;
}

const WalkSpeed = 1.2;
const StrideLength = 1.4;
const IdleSeconds = 4;
const TurnSpeed = 3.5;
/** 估：每隔幾秒有一個人買好出來 */
const ServeEvery = 9;
/** 估：同時在走的提袋的人最多幾個，看總共有幾個人 */
const getMostLeaving = (people: number): number => people >= 6 ? 2 : people > 1 ? 1 : 0;
/** Nearer than this one is there, metres */
const There = 0.08;
/** Nobody appears or goes away nearer than this in plain sight, metres */
const Plain = 28;

export default class ShopLine {
	public people: LinePerson[] = [];
	private count: number = 0;
	private wait: number = ServeEvery / 3;

	public constructor(private readonly key: string, private readonly plan: LinePlan, private readonly lookOf: (id: string) => number = (): number => 0) {
	}

	/** At once, as if they had been there for long: for a shop that is still far off */
	public fill(wish: LineWish): void {
		for (let i = this.waiting.length; i < this.getLength(wish); i++) {
			this.people.push(this.create(this.plan.spots[i], 'waits'));
		}
	}

	private get waiting(): LinePerson[] {
		return this.people.filter(({role}) => role === 'waits');
	}

	private getLength({people, isSelling, isQuarrel}: LineWish): number {
		// room for those who come out and for the one who pushes in
		const others = (isSelling ? getMostLeaving(people) : 0) + (isQuarrel && this.plan.aside ? 1 : 0);

		return Math.max(0, Math.min(this.plan.spots.length, people - others));
	}

	private create({x, z}: Spot, role: LinePerson['role'], hasBags: boolean = false): LinePerson {
		const {door} = this.plan;
		const number = this.count++;

		const id = `${this.key} ${number}`;

		return {
			id, look: pickLook(id, this.people.map(({look}) => look), this.lookOf), x, z, heading: Math.atan2(door.x - x, door.z - z), walking: false, phase: number * 0.37 % 1,
			role, hasBags, next: 0
		};
	}

	/** True once there */
	private walk(one: LinePerson, to: Spot, seconds: number): boolean {
		const {scale} = this.plan;
		const [dx, dz] = [to.x - one.x, to.z - one.z];
		const left = Math.hypot(dx, dz);

		if (left <= There * scale) {
			one.walking = false;

			return true;
		}

		const step = Math.min(left, WalkSpeed * scale * seconds);
		one.heading = Math.atan2(dx, dz);
		one.walking = true;
		one.x += dx / left * step;
		one.z += dz / left * step;
		one.phase = (one.phase + WalkSpeed * seconds / StrideLength) % 1;

		return false;
	}

	private static face(one: LinePerson, to: Spot, seconds: number): void {
		const rest = Math.atan2(to.x - one.x, to.z - one.z) - one.heading;
		const left = Math.atan2(Math.sin(rest), Math.cos(rest));

		one.heading += Math.sign(left) * Math.min(Math.abs(left), TurnSpeed * seconds);
		one.phase = (one.phase + seconds / IdleSeconds) % 1;
	}

	/** @param isSeen may the player see that somebody appears there, or is gone from there */
	public update(seconds: number, wish: LineWish, eye: Spot, isSeen: (spot: Spot) => boolean): void {
		const {door, spots, aside, way, scale} = this.plan;
		const length = this.getLength(wish);
		const isPlain = (spot: Spot): boolean => Math.hypot(spot.x - eye.x, spot.z - eye.z) < Plain * scale && isSeen(spot);
		const leaving = this.people.filter(({role}) => role === 'leaves').length;

		// too many: the last ones give up and go
		this.waiting.slice(length).forEach(one => {
			one.role = 'leaves';
		});

		this.wait -= seconds;

		if (wish.isSelling && way.length > 0 && this.wait <= 0 && leaving < getMostLeaving(wish.people)) {
			this.wait = ServeEvery;
			this.people.push(this.create(door, 'leaves', true));
			const [first, ...others] = this.waiting;

			// in goes the first, but the line does not shrink before one's eyes: nobody may be able to join it unseen
			if (first && others.length >= Math.ceil(length / 2) && !first.walking) {
				first.role = 'enters';
			}
		}

		// a new one comes along the way the others leave by, or from the end of the line
		const waiting = this.waiting.length;

		if (waiting < length && this.people.length < wish.people) {
			const from = [way[way.length - 1], spots[spots.length - 1]].find(spot => spot && !isPlain(spot));

			if (from) {
				this.people.push(this.create(from, 'waits'));
			}
		}

		const cutter = this.people.find(({role}) => role === 'cuts');

		if (wish.isQuarrel && aside && !cutter && waiting > 1) {
			this.people.push(this.create(isPlain(aside) ? door : aside, 'cuts'));
		} else if (cutter && !wish.isQuarrel) {
			cutter.role = 'leaves';
		}

		this.waiting.forEach((one, i) => {
			if (this.walk(one, spots[i], seconds)) {
				// the second one is the one pushed aside
				ShopLine.face(one, i === 1 && cutter && !cutter.walking ? cutter : i ? spots[i - 1] : door, seconds);
			}
		});

		if (cutter?.role === 'cuts' && this.walk(cutter, aside, seconds)) {
			ShopLine.face(cutter, spots[1], seconds);
		}

		this.people = this.people.filter(one => {
			if (one.role === 'enters') {
				return !this.walk(one, door, seconds);
			}

			if (one.role !== 'leaves') {
				return true;
			}

			if (one.next < way.length) {
				if (this.walk(one, way[one.next], seconds)) {
					one.next++;
				}

				return true;
			}

			one.phase = (one.phase + seconds / IdleSeconds) % 1;

			// at the end of its way: gone once nobody sees it
			return isPlain(one);
		});
	}
}

/** Metres between two people in a line, and from the door to the first */
const Apart = 0.85;
const FromDoor = 1.1;
/** How far those who leave go, metres */
const WayLength = 34;
/** Beside the line this far out, tried in this order: along the wall, or nearer to the street, metres */
const Tries = [0, -0.7, 0.7, 1.4, 2.1];

/** The front of a shop: the middle of its wall, looking along `rotation` as (sin, cos) */
export interface Front extends Spot {
	rotation: number;
	/** Half its width, and how far out the door and the end of its pavement are; map units */
	half: number;
	door: number;
	edge: number;
	scale: number;
}

/** Where they stand: along the wall on the side with more room, and out on the other. Null when there is no room for two */
export function planLine({x, z, rotation, door, edge, scale}: Front, isFree: (x: number, z: number) => boolean, most: number): LinePlan | null {
	const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];
	const at = (across: number, along: number): Spot => ({x: x + fz * across + fx * along, z: z - fx * across + fz * along});
	const middle = Math.max(door + 0.5 * scale, edge - 0.7 * scale);

	/** Step by step along the wall for as long as there is room, never far from the step before */
	const follow = (side: number, first: number, step: number, count: number, from: number): {spots: Spot[]; along: number[]} => {
		const spots: Spot[] = [];
		const along: number[] = [];

		for (let i = 0; i < count; i++) {
			const before = along[i - 1] ?? from;
			const across = side * (first + i * step) * scale;
			const out = Tries.map(aside => before + aside * scale).find(there => there > door && isFree(at(across, there).x, at(across, there).z));

			if (out === undefined) {
				break;
			}

			along.push(out);
			spots.push(at(across, out));
		}

		return {spots, along};
	};

	const lines = [1, -1].map(side => ({side, ...follow(side, FromDoor, Apart, most, middle)}));
	const line = lines[lines[1].spots.length > lines[0].spots.length ? 1 : 0];

	if (line.spots.length < 2) {
		return null;
	}

	const way = follow(-line.side, 1.5, 1.5, Math.ceil(WayLength / 1.5), middle + 0.4 * scale).spots;
	// no way out on that side: along the line, a step nearer to the street
	const back = way.length < 4 ? follow(line.side, 1.5, 1.5, Math.ceil(WayLength / 1.5), middle + 1.1 * scale).spots : way;
	const beside = at(line.side * (FromDoor + Apart) * scale, line.along[1] + 0.8 * scale);

	return {door: at(0, door), spots: line.spots, aside: isFree(beside.x, beside.z) ? beside : null, way: back, scale};
}
