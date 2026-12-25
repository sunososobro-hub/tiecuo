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
	/** Nowhere to be right now: not drawn */
	hidden?: boolean;
}

/** Where people may be. See Settlement */
export interface Town {
	allows(x: number, z: number): boolean;
	count(x: number, z: number, radius: number): number;
}

const Count = 30;
const Near = 4;
const Spread = 45;
const Lost = 70;
const IdleShare = 0.2;
export const WalkSpeed = 1.2;
/** Metres covered by one whole walking motion (two steps) */
const StrideLength = 1.4;
const IdleSeconds = 4;
/** A careful person steps away from somebody closer than this, metres */
const KeepAway = 2.5;
const PeoplePerBuilding = 2;
const PlaceTries = 8;
const Anywhere: Town = {allows: () => true, count: () => Count};

export default class Crowd {
	public walkers: Walker[] = [];

	public constructor(
		private readonly looks: number,
		private readonly random: () => number = Math.random,
		private readonly town: Town = Anywhere
	) {
	}

	/** A spot in town around the point; hidden if none is found */
	private place(x: number, z: number, scale: number, index: number): Walker {
		let walker: Walker;

		for (let i = 0; i < PlaceTries; i++) {
			walker = this.pick(x, z, scale, index);

			if (this.town.allows(walker.x, walker.z)) {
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
	 */
	public update(x: number, z: number, scale: number, deltaTime: number, wary: (walker: Walker) => boolean = (): boolean => false): void {
		while (this.walkers.length < Count) {
			this.walkers.push(this.place(x, z, scale, this.walkers.length));
		}

		// a lone farmhouse has a couple of people, not a whole street of them
		const most = this.town.count(x, z, Spread * scale) * PeoplePerBuilding;

		for (let i = 0; i < this.walkers.length; i++) {
			const walker = this.walkers[i];
			const far = Math.hypot(walker.x - x, walker.z - z) > Lost * scale;

			if (i >= most) {
				walker.hidden = true;
				continue;
			}

			if (far || walker.hidden || !this.town.allows(walker.x, walker.z)) {
				this.walkers[i] = this.place(x, z, scale, i);
				continue;
			}

			if (Math.hypot(walker.x - x, walker.z - z) < KeepAway * scale && wary(walker)) {
				walker.heading = Math.atan2(walker.x - x, walker.z - z);
				walker.walking = true;
			}

			if (!walker.walking) {
				walker.phase = (walker.phase + deltaTime / IdleSeconds) % 1;
				continue;
			}

			walker.heading += (this.random() - 0.5) * deltaTime;
			const nextX = walker.x + Math.sin(walker.heading) * WalkSpeed * scale * deltaTime;
			const nextZ = walker.z + Math.cos(walker.heading) * WalkSpeed * scale * deltaTime;

			// at the edge of town one turns back
			if (!this.town.allows(nextX, nextZ)) {
				walker.heading += Math.PI;
				continue;
			}

			walker.x = nextX;
			walker.z = nextZ;
			walker.phase = (walker.phase + WalkSpeed * deltaTime / StrideLength) % 1;
		}
	}
}
