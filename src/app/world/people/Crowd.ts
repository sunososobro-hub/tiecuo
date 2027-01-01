import {Home} from "./Settlement";
import {Hurt} from "~/lib/game/inspect";

/** People strolling around a point. Plain numbers only: no drawing here */
export interface Walker {
	x: number;
	z: number;
	/** Direction of walking and facing, as the instance shader wants it: atan2(dx, dz) */
	heading: number;
	look: number;
	walking: boolean;
	/** Fraction of the current motion, 0..1 */
	phase: number;
	/** Turning round on the spot until the heading is this */
	turning?: number;
	/** Nowhere to be right now: not drawn */
	hidden?: boolean;
	/** A careful one stands and keeps an eye on whoever comes near */
	watching?: boolean;
	/** Somebody of the book of households, who stays around this home. Without it: a passer-by */
	resident?: {id: string; home: Home};
	/** Stands and holds an arm up to be looked at, for so many seconds more; then turns away */
	showing?: number;
	/** The state of their arms, once somebody has asked for it */
	hurt?: Hurt;
	/** Runs when on the way home (#1148) */
	isHurried?: boolean;
}

/** Where people may be. See Settlement */
export interface Town {
	allows(x: number, z: number): boolean;
	count(x: number, z: number, radius: number): number;
	/** Homes whose people are to be met around the point */
	getHomes?(x: number, z: number, radius: number): Home[];
	/** Where everybody has a home, there are no passers-by */
	isHomesOnly?(x: number, z: number): boolean;
}

const Count = 20;
const Near = 4;
const Spread = 45;
const Lost = 70;
/** 街上是車多人少：路人大多站在家門口（#24） */
const IdleShare = 0.55;
export const WalkSpeed = 1.2;
const HurrySpeed = 3.4;
/** Metres covered by one whole walking motion (two steps) */
const StrideLength = 1.4;
const IdleSeconds = 4;
/** Nobody turns round in an instant. Radians a second */
const TurnSpeed = 3.5;
/** A careful person steps away from somebody closer than this, metres */
const KeepAway = 2.5;
const WatchFrom = 7;
const PeoplePerBuilding = 2;
const PlaceTries = 8;
/** 估：同一時間在外面走動的人佔幾成，其他人在家裡或出門了 */
const OutShare = 0.3;
/** How far from the walls of their home people stroll, metres */
const HomeReach = 15;
const DoorStep = 2;
/** Seconds between two looks at who lives around here */
const RosterSeconds = 1;
const Anywhere: Town = {allows: () => true, count: () => Count};

/** 0..1, always the same for the same words */
function getShare(text: string): number {
	let hash = 0x811C9DC5;

	for (let i = 0; i < text.length; i++) {
		hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
	}

	hash = Math.imul(hash ^ (hash >>> 15), 0x85EBCA6B);

	return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32;
}

export default class Crowd {
	public walkers: Walker[] = [];
	/** So many of the places are taken by people who are not the crowd's (#1148) */
	private reserved: number = 0;
	private rosterWait: number = 0;
	/** Residents who have gone in for good: they are not called out again */
	private readonly indoors: Set<string> = new Set();

	public constructor(
		private readonly looks: number,
		private readonly random: () => number = Math.random,
		private readonly town: Town = Anywhere
	) {
	}

	/** Others are drawn as well: the crowd gives up its farthest ones, so that there are never more people than before */
	public reserve(count: number, x: number, z: number): void {
		this.reserved = Math.min(Count, count);
		const away = ({hidden, x: px, z: pz}: Walker): number => hidden ? Infinity : Math.hypot(px - x, pz - z);

		while (this.walkers.length > Count - this.reserved) {
			const farthest = this.walkers.reduce((far, walker, i) => away(walker) > away(this.walkers[far]) ? i : far, 0);
			this.walkers.splice(farthest, 1);
		}
	}

	private allows(walker: Walker, x: number, z: number): boolean {
		return this.town.allows(x, z) && (Boolean(walker.resident) || !this.town.isHomesOnly?.(x, z));
	}

	/** The same person always has the same looks */
	public lookOf(id: string): number {
		return Math.floor(getShare(`${id} look`) * this.looks);
	}

	/** Somebody in front of their own home. They always come from the same side */
	private leaveHome(id: string, home: Home, scale: number): Walker {
		const side = getShare(`${id} side`) * Math.PI * 2;
		let angle: number, px: number, pz: number;

		// the side of the house that faces the road is no place to stand: the next one then
		for (let turn = 0; turn < 4; turn++) {
			angle = side + turn * Math.PI / 2;
			const [dx, dz] = [Math.sin(angle), Math.cos(angle)];
			// from the middle to the wall in that direction
			const wall = Math.min(home.halfX / Math.abs(dx || 1e-6), home.halfZ / Math.abs(dz || 1e-6));
			const distance = wall + DoorStep * scale;
			[px, pz] = [home.x + dx * distance, home.z + dz * distance];

			if (this.town.allows(px, pz)) {
				break;
			}
		}

		return {
			x: px,
			z: pz,
			heading: angle,
			look: this.lookOf(id),
			walking: getShare(`${id} walks`) >= IdleShare,
			phase: this.random(),
			resident: {id, home}
		};
	}

	/** Lets the people who live around the point take the places of passers-by */
	private callResidents(x: number, z: number, scale: number, goingHome: (walker: Walker) => boolean): void {
		const here = new Set(this.walkers.map(walker => walker.resident?.id));
		const free = this.walkers.flatMap((walker, i) => walker.resident ? [] : [i]);
		const out: {id: string; share: number; home: Home}[] = [];

		for (const home of this.town.getHomes?.(x, z, Spread * scale) ?? []) {
			for (const {id} of home.residents) {
				const share = getShare(id);

				if (share < OutShare && !here.has(id) && !this.indoors.has(id)) {
					out.push({id, share, home});
				}
			}
		}

		// more people than places: the same ones win every time
		out.sort((a, b) => a.share - b.share);

		for (const {id, home} of out) {
			if (free.length === 0) {
				break;
			}

			const walker = this.leaveHome(id, home, scale);

			// one who would turn straight round does not come out at all
			if (goingHome(walker)) {
				this.indoors.add(id);
				continue;
			}

			this.walkers[free.shift()] = walker;
		}
	}

	/** Walks one step towards home. True once through the door */
	private stepHome(walker: Walker, scale: number, deltaTime: number): boolean {
		const {home} = walker.resident;
		const speed = walker.isHurried ? HurrySpeed : WalkSpeed;
		const step = speed * scale * deltaTime;

		if (Math.abs(walker.x - home.x) <= home.halfX + step && Math.abs(walker.z - home.z) <= home.halfZ + step) {
			return true;
		}

		walker.heading = Math.atan2(home.x - walker.x, home.z - walker.z);
		walker.walking = true;
		walker.x += Math.sin(walker.heading) * step;
		walker.z += Math.cos(walker.heading) * step;
		walker.phase = (walker.phase + speed * deltaTime / StrideLength) % 1;

		return false;
	}

	private show(walker: Walker, x: number, z: number, deltaTime: number): void {
		walker.showing -= deltaTime;
		walker.phase = (walker.phase + deltaTime / IdleSeconds) % 1;

		if (walker.showing > 0) {
			walker.walking = false;
			walker.turning = Math.atan2(x - walker.x, z - walker.z);
			this.turn(walker, deltaTime);
			return;
		}

		// has had enough of it
		walker.showing = undefined;
		walker.turning = undefined;
		walker.heading = Math.atan2(walker.x - x, walker.z - z);
		walker.walking = true;
	}

	private turn(walker: Walker, deltaTime: number): void {
		const rest = walker.turning - walker.heading;
		const left = Math.atan2(Math.sin(rest), Math.cos(rest));
		const step = TurnSpeed * deltaTime;

		if (Math.abs(left) <= step) {
			walker.heading = walker.turning;
			walker.turning = undefined;
		} else {
			walker.heading += Math.sign(left) * step;
		}
	}

	/** Has gone far enough from home, and is still going */
	private isLeaving({resident: {home}, x, z}: Walker, nextX: number, nextZ: number, scale: number): boolean {
		const reach = Math.hypot(home.halfX, home.halfZ) + HomeReach * scale;
		const next = Math.hypot(nextX - home.x, nextZ - home.z);

		return next > reach && next > Math.hypot(x - home.x, z - home.z);
	}

	/** Those who went in may come out again: it is morning (#1148) */
	public callOut(): void {
		this.indoors.clear();
	}

	/** Takes a neighbour off the street for good (#4) */
	public remove(index: number, x: number, z: number, scale: number): void {
		this.indoors.add(this.walkers[index].resident.id);
		this.walkers[index] = this.place(x, z, scale, index);
	}

	/** A spot in town around the point; hidden if none is found */
	private place(x: number, z: number, scale: number, index: number): Walker {
		let walker: Walker;

		for (let i = 0; i < PlaceTries; i++) {
			walker = this.pick(x, z, scale, index);

			if (this.allows(walker, walker.x, walker.z)) {
				return walker;
			}
		}

		walker.hidden = true;

		return walker;
	}

	private pick(x: number, z: number, scale: number, index: number): Walker {
		const angle = this.random() * Math.PI * 2;
		const distance = (Near + Math.sqrt(this.random()) * (Spread - Near)) * scale;

		return {
			x: x + Math.cos(angle) * distance,
			z: z + Math.sin(angle) * distance,
			heading: this.random() * Math.PI * 2,
			look: index % this.looks,
			walking: this.random() >= IdleShare,
			phase: this.random()
		};
	}

	/**
	 * @param scale map units per metre here (the map is stretched away from the equator)
	 * @param goingHome who is on the way in for good
	 */
	public update(
		x: number, z: number, scale: number, deltaTime: number,
		wary: (walker: Walker) => boolean = (): boolean => false,
		goingHome: (walker: Walker) => boolean = (): boolean => false
	): void {
		while (this.walkers.length < Count - this.reserved) {
			this.walkers.push(this.place(x, z, scale, this.walkers.length));
		}

		this.rosterWait -= deltaTime;

		if (this.rosterWait <= 0) {
			this.rosterWait = RosterSeconds;
			this.callResidents(x, z, scale, goingHome);
		}

		// a lone farmhouse has a couple of people, not a whole street of them
		const most = this.town.count(x, z, Spread * scale) * PeoplePerBuilding;

		for (let i = 0; i < this.walkers.length; i++) {
			const walker = this.walkers[i];
			const far = Math.hypot(walker.x - x, walker.z - z) > Lost * scale;

			if (i >= most && !walker.resident) {
				walker.hidden = true;
				continue;
			}

			if (far || walker.hidden || !this.allows(walker, walker.x, walker.z)) {
				this.walkers[i] = this.place(x, z, scale, i);
				continue;
			}

			if (walker.showing > 0) {
				this.show(walker, x, z, deltaTime);
				continue;
			}

			if (walker.resident && goingHome(walker)) {
				if (this.stepHome(walker, scale, deltaTime)) {
					this.indoors.add(walker.resident.id);
					this.walkers[i] = this.place(x, z, scale, i);
				}

				continue;
			}

			const gap = Math.hypot(walker.x - x, walker.z - z) / scale;
			walker.watching = gap >= KeepAway && gap < WatchFrom && wary(walker);

			if (walker.watching) {
				walker.heading = Math.atan2(x - walker.x, z - walker.z);
				walker.phase = (walker.phase + deltaTime / IdleSeconds) % 1;
				continue;
			}

			if (gap < KeepAway && wary(walker)) {
				walker.heading = Math.atan2(walker.x - x, walker.z - z);
				walker.walking = true;
				walker.turning = undefined;
			}

			if (walker.turning !== undefined) {
				this.turn(walker, deltaTime);
				continue;
			}

			if (!walker.walking) {
				walker.phase = (walker.phase + deltaTime / IdleSeconds) % 1;
				continue;
			}

			walker.heading += (this.random() - 0.5) * deltaTime;
			const nextX = walker.x + Math.sin(walker.heading) * WalkSpeed * scale * deltaTime;
			const nextZ = walker.z + Math.cos(walker.heading) * WalkSpeed * scale * deltaTime;

			if (walker.resident && this.isLeaving(walker, nextX, nextZ, scale)) {
				const {home} = walker.resident;
				walker.turning = Math.atan2(home.x - walker.x, home.z - walker.z);
				continue;
			}

			// at the edge of town one turns back
			if (!this.allows(walker, nextX, nextZ)) {
				walker.turning = walker.heading + Math.PI;
				continue;
			}

			walker.x = nextX;
			walker.z = nextZ;
			walker.phase = (walker.phase + WalkSpeed * deltaTime / StrideLength) % 1;
		}
	}
}
