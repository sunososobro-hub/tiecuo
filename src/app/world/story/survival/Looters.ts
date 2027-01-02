import {share} from "../../../../lib/game/ledger";
import {pickLooks} from "../../../../lib/game/story/looks";
import {LinePerson, planLine, Spot} from "../../../../lib/game/story/shopLine";
import type {TownNumbers} from "../../../../lib/game/story/town";
import type {StoreFront} from "../../../systems/StoreSystem";

/** Metres: so near a shop has to be, and nobody starts there before the eyes of the player nearer than this */
const Reach = 60;
const Unseen = 12;
/** So near they notice the player, metres */
const Notices = 11;
const LookEvery = 1;
/** Seconds they stare before they run, and stay inside between two trips */
const Stares = 1.4;
const Inside = 5;
const WalkSpeed = 1.1;
const RunSpeed = 4.4;
const StrideLength = 1.4;
const TurnSpeed = 5;
/** How far from the door they put it down, in steps of the way: 1.5 m each */
const Trip = 8;

interface Looter extends LinePerson {
	state: 'inside' | 'carries' | 'returns' | 'stares' | 'runs';
	wait: number;
}

export interface LootersPlace {
	getFronts(x: number, z: number, reach: number): StoreFront[];
	isFree(x: number, z: number): boolean;
	isInView(x: number, z: number): boolean;
	lookOf(id: string): number;
}

/** In some nights somebody carries things out of a shop that was pried open (#1148, W6). When the player comes near they look up, and run */
export default class Looters {
	private shop: StoreFront = null;
	private way: Spot[] = [];
	private all: Looter[] = [];
	private wait: number = 0;
	/** Nights and shops from which they ran off */
	private readonly scared: Set<string> = new Set();
	private key: string = '';

	public constructor(private readonly place: LootersPlace, private readonly numbers: TownNumbers['looters']) {
	}

	public get people(): LinePerson[] {
		return this.all.filter(({state}) => state !== 'inside');
	}

	public clear(): void {
		this.all = [];
		this.shop = null;
		this.wait = 0;
	}

	/** Somebody is at it in that shop in this night: the same for the same seed */
	public static isNight({share: nights}: TownNumbers['looters'], seed: number, shop: number, night: number): boolean {
		return share(`${seed} looters ${shop} ${night}`) < nights;
	}

	/**
	 * @param night which one it is, or null while nobody does that
	 * @param isPried has this shop been pried open and not burnt
	 */
	public update(x: number, z: number, scale: number, seconds: number, seed: number, night: number | null, isPried: (front: StoreFront) => boolean): void {
		this.wait -= seconds;

		if (this.wait <= 0) {
			this.wait = LookEvery;
			this.look(x, z, scale, seed, night, isPried);
		}

		const isNear = this.all.some(one => one.state !== 'inside' && Math.hypot(one.x - x, one.z - z) < Notices * scale);

		if (isNear && !this.scared.has(this.key)) {
			this.scared.add(this.key);

			for (const one of this.all) {
				one.wait = Stares + one.look % 3 * 0.2;
				// whoever is still in there stays in there
				one.state = one.state === 'inside' ? 'inside' : 'stares';
			}

			this.all = this.all.filter(({state}) => state !== 'inside');
		}

		this.all = this.all.filter(one => this.move(one, x, z, scale, seconds));
	}

	private look(x: number, z: number, scale: number, seed: number, night: number | null, isPried: (front: StoreFront) => boolean): void {
		if (this.shop) {
			const isGone = night === null || Math.hypot(this.shop.x - x, this.shop.z - z) > (Reach + 25) * scale;

			// before one's eyes nobody goes away: they run
			if (isGone) {
				this.all.filter(({state}) => state !== 'runs' && state !== 'inside').forEach(one => one.state = 'runs');
				this.all = this.all.filter(({state}) => state !== 'inside');
			}

			if (this.all.length === 0) {
				this.shop = null;
			}

			return;
		}

		if (night === null) {
			return;
		}

		const away = (shop: StoreFront): number => Math.hypot(shop.x - x, shop.z - z);
		const fronts = this.place.getFronts(x, z, Reach)
			.filter(front => away(front) > Unseen * scale && isPried(front) && Looters.isNight(this.numbers, seed, front.id, night) && !this.scared.has(`${front.id} ${night}`))
			.sort((a, b) => away(a) - away(b));

		for (const front of fronts) {
			const plan = planLine(front, this.place.isFree, 2);

			if (!plan || plan.way.length < 4) {
				continue;
			}

			this.shop = front;
			this.key = `${front.id} ${night}`;
			this.way = [plan.door, ...plan.way];
			const ids = Array.from({length: this.numbers.people}, (_, i) => `looter ${this.key} ${i}`);
			const looks = pickLooks(ids, this.place.lookOf);

			this.all = ids.map((id, i): Looter => ({
				id, look: looks[i], ...plan.door, heading: front.rotation, walking: false, phase: i * 0.4,
				role: 'leaves', hasBags: true, next: 1, state: 'inside', wait: 0.5 + i * 4
			}));

			return;
		}
	}

	/** False when one is gone */
	private move(one: Looter, x: number, z: number, scale: number, seconds: number): boolean {
		const {way} = this;
		const end = Math.min(Trip, way.length - 1);

		switch (one.state) {
			case 'inside':
				one.wait -= seconds;

				if (one.wait <= 0) {
					Object.assign(one, {state: 'carries', hasBags: true, next: 1, ...way[0]});
				}

				return true;
			case 'carries':
				if (this.walk(one, way[one.next], WalkSpeed, scale, seconds) && ++one.next > end) {
					Object.assign(one, {state: 'returns', hasBags: false, next: end - 1});
				}

				return true;
			case 'returns':
				if (this.walk(one, way[one.next], WalkSpeed * 1.2, scale, seconds) && --one.next < 0) {
					Object.assign(one, {state: 'inside', wait: Inside});
				}

				return true;
			case 'stares':
				one.walking = false;
				one.wait -= seconds;
				Looters.turn(one, Math.atan2(x - one.x, z - one.z), seconds);

				if (one.wait <= 0) {
					one.state = 'runs';
					// away from the player along the way, never through them
					one.next = way.findIndex((spot, i) => i >= Math.max(1, one.next) || i === way.length - 1);
				}

				return true;
			default:
				if (one.next < way.length) {
					if (this.walk(one, way[one.next], RunSpeed, scale, seconds)) {
						one.next++;
					}

					return true;
				}

				one.walking = false;

				return this.place.isInView(one.x, one.z) && Math.hypot(one.x - x, one.z - z) < Reach * scale;
		}
	}

	private static turn(one: Looter, heading: number, seconds: number): void {
		const off = Math.atan2(Math.sin(heading - one.heading), Math.cos(heading - one.heading));

		one.heading += Math.sign(off) * Math.min(Math.abs(off), TurnSpeed * seconds);
	}

	/** True when it is there */
	private walk(one: Looter, to: Spot, speed: number, scale: number, seconds: number): boolean {
		const [dx, dz] = [to.x - one.x, to.z - one.z];
		const left = Math.hypot(dx, dz);
		const step = Math.min(left, speed * scale * seconds);

		one.walking = true;
		one.phase = (one.phase + speed * seconds / StrideLength) % 1;

		if (left > 1e-6) {
			Looters.turn(one, Math.atan2(dx, dz), seconds);
			one.x += dx / left * step;
			one.z += dz / left * step;
		}

		return left - step < 0.05 * scale;
	}
}
