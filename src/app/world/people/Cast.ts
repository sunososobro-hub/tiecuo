import '../../../../partmoor/motion.js';
import {Fine, PersonBody, PeopleBodies, HeroBody} from "./PeopleLoader";
import {armBone, OnArm, seenOnArm, wearOnArm} from "./armWear";
import {Hurt} from "~/lib/game/inspect";

/** A body in its clothes: what the graphics card keeps once, however many wear it */
export interface Costume extends Fine {
	mesh: PartmoorPerson['mesh'];
	/** Instead of the colors of the mesh */
	color?: Float32Array;
	picture: ImageBitmap;
	/** Lies on the skin, see-through at its edges */
	isOnSkin?: boolean;
}

/** The arms of a neighbour (#286) */
export interface ArmLook {
	hurt: Hurt;
	/** Holds the arm up for the player: sleeve rolled up, bandage off */
	isShowing: boolean;
}

/** Where somebody is right now. Map units; `turn` as atan2(dx, dz) */
export interface Place {
	x: number;
	y: number;
	z: number;
	turn: number;
	/** Map units per metre */
	scale: number;
}

interface Role {
	man: PartmoorMan;
	costume: Costume;
	/** A wound or a bandage, drawn with the same bones */
	worn?: Costume;
	isShowing?: boolean;
	/** The frame in which they were last asked for */
	seen: number;
	/** Lying on the ground for so many seconds; not set for those who stand */
	down?: number;
	wait?: number;
	hits?: number;
}

export interface Eye {
	x: number;
	y: number;
	z: number;
}

/** How many of the nearest people have feet that stay put and are worked out in every frame. For the automatic picture quality: lower is cheaper */
export const PeopleDetail = {near: 8};

/** Frames after which somebody who is no longer asked for is forgotten */
const Forget = 240;
/** One struck down lies there this long, then goes into the ground. Seconds */
const LieSeconds = 25;
const SinkSeconds = 3;
const SinkDepth = 0.6;
/** The part of the fall in the motion `Turn`, which goes on with getting up again */
const Fall = {from: 0.05, to: 0.3, hold: true, fade: 0.12};
const SlopeReach = 0.4;
/** Clothes tints of the dead (#406), multiplied into the vertex colours: muted, dirty, none the same twice in a group */
const DeadTintColors: [number, number, number][] = [
	[1, 1, 1], [0.55, 0.62, 0.85], [0.85, 0.55, 0.5], [0.55, 0.75, 0.55],
	[0.9, 0.8, 0.5], [0.65, 0.55, 0.8], [0.5, 0.7, 0.75], [0.8, 0.65, 0.55]
];

/**
 * Who is on the street and how they move, for the new engine: every person has bones, posed anew all the time (partmoor's `motion`),
 * instead of a round of still pictures. The rules of the game say who is where; `src/app/three/people.ts` draws `shown`.
 */
/** The vertex colours under one tint */
const tinted = (color: Float32Array, tint: [number, number, number]): Float32Array => {
	const out = color.slice();

	for (let i = 0; i < out.length; i++) {
		out[i] *= tint[i % 3];
	}

	return out;
};

export default class Cast {
	/** Everybody of this frame */
	public shown: Role[] = [];
	private readonly motion: PartmoorMotion;
	private readonly roles: Map<object, Role> = new Map();
	private readonly bodies: Map<PartmoorPerson['bones'], object> = new Map();
	private readonly costumes: Map<string, Costume> = new Map();
	private readonly fallen: {role: Role; y: number}[] = [];
	private frame: number = 0;
	private seeds: number = 0;

	public constructor(
		private readonly people: PeopleBodies,
		private readonly masked: ImageBitmap,
		private readonly deadPicture: ImageBitmap,
		private readonly getHeight: (x: number, z: number) => number | null
	) {
		const {motions} = people;
		const has = (name: string, other: string): string => motions[name] ? name : other;

		this.motion = Partmoor.createMotion({
			motions,
			styles: {
				living: {
					still: motions.Stand ? ['Stand', 'Stand', 'Stand', 'StandBack', 'StandHips'] : ['Idle'],
					moves: motions.Jog ? ['Walk', 'Jog', 'Run'] : ['Walk', 'Run']
				},
				hero: {still: [has('Stand', 'Idle')], moves: motions.Jog ? ['Walk', 'Jog', 'Run'] : ['Walk', 'Run']},
				dead: {still: ['ZIdle'], moves: ['ZWalk']}
			}
		});
	}

	/** Starts a new frame: who is not asked for again is not there */
	public begin(): void {
		this.frame++;
		this.shown = [];
	}

	/** A neighbour. `who` stays the same object for as long as it is the same one */
	public putPerson(who: object, look: number, careful: boolean, place: Place, eyes: Eye | null, carry: {L: number; R: number}, arms?: ArmLook): PartmoorMan {
		const isSleeved = arms?.hurt.cover === 'sleeves' && !arms.isShowing;
		const clothes = `${careful ? 'careful' : 'plain'}${isSleeved ? ' sleeved' : ''}`;
		const role = this.put(who, 'living', this.people.models[look], clothes, look, place);
		const {man} = role;

		role.worn = arms ? this.getWorn(look, arms) : undefined;
		this.showArm(role, arms);
		man.look = eyes;
		man.carry = carry;

		return man;
	}

	private showArm(role: Role, arms?: ArmLook): void {
		const isShowing = Boolean(arms?.isShowing);

		if (isShowing === Boolean(role.isShowing)) {
			return;
		}

		role.isShowing = isShowing;

		if (!isShowing) {
			role.man.stop(0.5);
			return;
		}

		const motion = `ShowArm${armBone(arms.hurt)}`;

		// younger than the other motions: without it the arm just hangs
		if (this.people.motions[motion]) {
			role.man.play(motion, {legs: false, hold: true, fade: 0.45});
		}
	}

	/** @param wait seconds until it can bite again: when that starts anew without a blow, it has just bitten */
	public putDead(who: object, look: number, place: Place, wait: number, hits: number, goal: Eye | null, tint: number = 0): void {
		const role = this.put(who, 'dead', this.people.models[look], `dead ${tint}`, look, place);

		if (wait > (role.wait ?? wait) + 0.5 && hits === role.hits) {
			role.man.play('ZBite', {legs: false, fade: 0.1});
		}

		role.wait = wait;
		role.hits = hits;
		role.man.look = goal;
	}

	/** Somebody of the player's family, each in their own body */
	public putKin(who: object, body: HeroBody, index: number, place: Place, eyes: Eye | null): void {
		this.put(who, 'living', body, 'kin', index, place).man.look = eyes;
	}

	/** The player's own body */
	public putPlayer(who: object, hero: HeroBody | null, look: number, place: Place): void {
		const role = this.put(who, 'hero', hero ?? this.people.models[look], hero ? 'hero' : 'plain', look, place);

		role.worn = hero?.outfit;
	}

	/** One of the dead is struck down: it falls over and stays there for a while */
	public fell(who: object): void {
		const role = this.roles.get(who);

		if (!role) {
			return;
		}

		this.roles.delete(who);
		role.down = 0;
		role.man.look = null;
		role.man.play('Turn', Fall);
		this.fallen.push({role, y: role.man.y});
	}

	public update(deltaTime: number, eye: Eye): void {
		for (const {role, y} of this.fallen) {
			role.down += deltaTime;
			role.man.y = y - Math.max(0, role.down - LieSeconds) / SinkSeconds * SinkDepth * role.man.scale;
			this.shown.push(role);
		}

		while (this.fallen.length > 0 && this.fallen[0].role.down > LieSeconds + SinkSeconds) {
			this.fallen.shift();
		}

		for (const [who, role] of this.roles) {
			if (this.frame - role.seen > Forget) {
				this.roles.delete(who);
			}
		}

		this.motion.near = PeopleDetail.near;
		this.motion.update(this.shown.map(role => role.man), deltaTime, eye);
	}

	private put(who: object, style: string, body: PersonBody | HeroBody, clothes: string, look: number, place: Place): Role {
		const costume = this.getCostume(body, clothes, look);
		let role = this.roles.get(who);

		if (!role || role.man.body !== this.getBody(body)) {
			role = {man: this.motion.person(this.getBody(body), {style, seed: this.seeds++}), costume, seen: this.frame};
			this.roles.set(who, role);
		} else if (role.seen < this.frame - 1) {
			// was away: no steps from where it stood before
			role.man.ready = false;
		}

		const {man} = role;
		const tall = 'tall' in body ? body.tall : 1;

		Object.assign(man, place, {scale: place.scale * tall});
		role.costume = costume;
		role.seen = this.frame;
		this.setSlope(man, place);
		this.shown.push(role);

		return role;
	}

	/** Only for those whose feet are worked out. Not indoors, where the floor is not the ground */
	private setSlope(man: PartmoorMan, {x, y, z, scale}: Place): void {
		man.slopeX = man.slopeZ = 0;

		if (!man.detail) {
			return;
		}

		const step = SlopeReach * scale;
		const [here, east, north] = [this.getHeight(x, z), this.getHeight(x, z + step), this.getHeight(x + step, z)];

		if (here !== null && east !== null && north !== null && Math.abs(here - y) < 0.2) {
			man.slopeX = (north - here) / step;
			man.slopeZ = (east - here) / step;
		}
	}

	private getBody({bones}: {bones: PartmoorPerson['bones']}): object {
		if (!this.bodies.has(bones)) {
			this.bodies.set(bones, this.motion.body(bones));
		}

		return this.bodies.get(bones);
	}

	private getWorn(look: number, {hurt, isShowing}: ArmLook): Costume | undefined {
		const what: OnArm | null = this.people.wounds ? seenOnArm(hurt, isShowing) : null;

		if (!what) {
			return undefined;
		}

		const key = `${what} ${hurt.arm} ${hurt.spot} ${look}`;
		let costume = this.costumes.get(key);

		if (!costume) {
			costume = {
				mesh: wearOnArm(this.people.models[look], what, hurt),
				picture: this.people.wounds,
				isOnSkin: what !== 'bandage'
			};
			this.costumes.set(key, costume);
		}

		return costume;
	}

	private getCostume(body: PersonBody | HeroBody, clothes: string, look: number): Costume {
		const key = clothes === 'hero' ? clothes : `${clothes} ${look}`;
		let costume = this.costumes.get(key);

		if (!costume) {
			const isCareful = clothes.startsWith('careful');
			const worn = clothes.endsWith(' sleeved') && 'sleeved' in body ? body.sleeved : body;

			const tint = clothes.startsWith('dead ') ? DeadTintColors[Number(clothes.slice(5)) % DeadTintColors.length] : null;

			costume = {
				mesh: worn.mesh,
				color: isCareful ? (worn as PersonBody).gloved : tint && worn.mesh.color ? tinted(worn.mesh.color, tint) : undefined,
				picture: 'picture' in body ? body.picture :
					isCareful ? this.masked : clothes.startsWith('dead') ? this.deadPicture : this.people.picture,
				...('relief' in body ? {farther: body.farther, relief: body.relief, surface: body.surface} : {})
			};
			this.costumes.set(key, costume);
		}

		return costume;
	}
}
