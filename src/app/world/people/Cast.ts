import '../../../../partmoor/motion.js';
import '../../../../partmoor/actions/actors.js';
import '../../../../partmoor/drive/ragdoll.js';
import {Fine, PersonBody, PeopleBodies, HeroBody} from "./PeopleLoader";
import {armBone, OnArm, seenOnArm, wearOnArm} from "./armWear";
import sitOnScooter, {sitAsRider} from "./riderSeat";
import {closeHands, getMotorcyclePose, getRidingPose} from "../street/riderPose";
import {Hurt} from "~/lib/game/inspect";
import {SickColor} from "~/lib/game/dead";
import deadPose from "./deadPose";
import holdGun, {GunInHands, GunPose} from "./holdGun";
import scaredPose from "./scaredPose";
import windedPose from "./windedPose";
import folkPose, {folkMotion} from "../folk/folkPose";
import wearRobe from "../folk/robe";
import type {Opened} from "./neighbour";
import {isIslandShown} from "~/lib/scenery/island";
import {FitFace, fitFaceAway, scaredFaceOf} from "./scaredFace";
import {measure} from "~/app/three/timing";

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

/** Where a ridden scooter is, and how it stands */
export interface Saddle extends Place {
	pitch: number;
	lean: number;
	/** On a motorcycle (#1335): how far the rider hangs into the bend, 1 to the right, -1 to the left */
	over?: number;
}

/** Over the clothes of one of the island */
export interface FolkDress {
	/** The colors of a robe (`folk/robe.ts`) */
	wear?: string[];
	isBald: boolean;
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

interface Role extends PartmoorRole {
	costume: Costume;
	/** A wound or a bandage, drawn with the same bones */
	worn?: Costume;
	wait?: number;
	hits?: number;
	/** Which pose of the game of the first of the dead it holds */
	posed?: SurvivorPose;
	/** What one of the island is at (#1194) */
	doing?: string | null;
	/** When one of the dead jerks again, ms */
	jerk?: number;
}

export type SurvivorPose = 'hide' | 'kneel' | 'press' | 'pant' | 'duck' | 'lie' | 'shield' | 'scoot' | 'knocked' | 'winded' | 'stagger' | null;

/** The motion of each pose. 'hide': not `CowerLow`, that one is down on the knees (#760). 'lie': the fall of `Turn`, on the back */
const Poses: Record<Exclude<SurvivorPose, null>, [string, {from?: number; to?: number; legs?: boolean}]> = {
	// out of breath (#860): hands on the knees; on the run only the upper half
	winded: ['Winded', {}], stagger: ['Stagger', {legs: false}],
	hide: ['Cower', {}], pant: ['Fear', {}], duck: ['CowerFlat', {}], kneel: ['CowerLow', {}], press: ['Press', {}], lie: ['Turn', {from: 0.29, to: 0.3}],
	shield: ['Shield', {}], scoot: ['Scoot', {}], knocked: ['Turn', {from: 0.05, to: 0.3}]
};

/** One of the dead under or behind a vehicle */
interface Run {
	who: object;
	role: Role;
	/** Null: it only falls, by the motion */
	doll: PartmoorDoll | null;
	/** As `put` was asked for it */
	scale: number;
	body: PersonBody;
	clothes: string;
	look: number;
	isDead: boolean;
	age: number;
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
/** Run over (#546): how many bodies at once tumble for real, the others only fall; how many are kept */
const PhoneDolls = 4;
const DeskDolls = 8;
const MostBodies = 16;
/** 估：lies so long before it gets up again, or before the dead one goes into the ground. Seconds */
const UpAfter = 1.2;
const SimpleUpAfter = 2.5;
const DeadFor = 20;
/** The part of the fall in the motion `Turn`, which goes on with getting up again */
const Fall = {from: 0.05, to: 0.3, hold: true, fade: 0.12};
const SlopeReach = 0.4;
/** Clothes tints of the dead (#406), multiplied into the vertex colours: muted, dirty, none the same twice in a group */
const DeadTintColors: [number, number, number][] = [
	[1, 1, 1], [0.55, 0.62, 0.85], [0.85, 0.55, 0.5], [0.55, 0.75, 0.55],
	[0.9, 0.8, 0.5], [0.65, 0.55, 0.8], [0.5, 0.7, 0.75], [0.8, 0.65, 0.55], SickColor
];

/**
 * Who is on the street and how they move: every person has bones, posed anew all the time (partmoor's `motion`),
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
	private readonly actors: PartmoorActors<Role>;
	private readonly costumes: Map<string, Costume> = new Map();
	private readonly deadRoles: WeakMap<object, Role> = new WeakMap();
	private readonly dolls: PartmoorRagdolls;
	/** Those on a saddle in this frame */
	private readonly riders: {role: Role; person: PartmoorPerson; place: Saddle}[] = [];
	private readonly ridingPoses: Map<object, PartmoorSitPose> = new Map();
	private player: Role = null;
	private playerBones: PartmoorPerson['bones'] = null;
	/** The player's body while it falls, lies and gets up (#529) */
	private doll: PartmoorDoll = null;

	/** What the player is to hold, set anew in every frame; null for empty hands (#592) */
	public playerGunPose: GunPose | null = null;
	/** Where that gun is after `update`, for whoever draws it */
	public playerGun: GunInHands | null = null;

	public constructor(
		private readonly people: PeopleBodies,
		private readonly masked: ImageBitmap,
		private readonly deadPicture: ImageBitmap,
		getHeight: (x: number, z: number) => number | null,
		depth?: (x: number, z: number, radius: number, y: number) => number
	) {
		const posed = windedPose(scaredPose(deadPose(people.motions)));
		// nobody else sits or kneels, and every body keeps the tracks of all motions
		const motions = isIslandShown() ? folkPose(posed) : posed;
		this.motions = motions;
		// asphalt; nobody lies on a roof, so the ground is the ground
		this.dolls = Partmoor.createRagdolls({ground: (x, z) => getHeight(x, z), depth, friction: 0.85});

		const has = (name: string, other: string): string => motions[name] ? name : other;

		const motion = Partmoor.createMotion({
			motions,
			styles: {
				living: {
					still: motions.Stand ? ['Stand', 'Stand', 'Stand', 'StandBack', 'StandHips'] : ['Idle'],
					moves: motions.Jog ? ['Walk', 'Jog', 'Run'] : ['Walk', 'Run']
				},
				hero: {still: [has('Stand', 'Idle')], moves: motions.Jog ? ['Walk', 'Jog', 'Run'] : ['Walk', 'Run']},
				// the fast ones run (#614)
				dead: {still: ['ZIdle'], moves: ['ZWalk', 'Run']}
			}
		});
		this.actors = Partmoor.createActors<Role>(motion, {
			getHeight, forget: Forget, slopeReach: SlopeReach, lie: LieSeconds, sink: SinkSeconds, sinkDepth: SinkDepth
		});
	}

	private readonly motions: Record<string, PartmoorMotionClip>;

	/** Those run over, until they are up again or gone (#546) */
	private readonly run: Run[] = [];
	/** Who got up again, and where: the rules take them back */
	public readonly gotUp: {who: object; x: number; z: number; turn: number}[] = [];

	/** Everybody of this frame */
	public get shown(): Role[] {
		return this.actors.shown;
	}

	/** The player's own body is in the picture: its feet are seen */
	public get showsPlayer(): boolean {
		return this.player !== null && this.shown.includes(this.player);
	}

	/** Everybody of this frame who stands or walks by themselves: nobody on a saddle and nobody who tumbles */
	public get onFeet(): PartmoorMan[] {
		const others = new Set([...this.riders, ...this.run].map(({role}) => role));

		return this.shown.filter(role => !others.has(role) && !(this.doll && role === this.player)).map(({man}) => man);
	}

	/** Starts a new frame: who is not asked for again is not there */
	public begin(): void {
		this.actors.begin();
		this.riders.length = 0;
		this.playerGunPose = null;
		this.playerGun = null;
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

	/** One of the living in the game of the first of the dead (#728): in hiding they squat, out of breath they bend */
	public putSurvivor(who: object, look: number, place: Place, pose: SurvivorPose, isScared: boolean = false): void {
		const role = this.put(who, 'living', this.people.models[look], 'plain', look, place);
		const [motion, part] = pose ? Poses[pose] : [null, {}];

		// eyes and mouth wide open (#773)
		role.worn = isScared ? this.getFace(look) : undefined;

		// from one pose straight into the next
		if (role.posed !== pose) {
			role.posed = pose;
			role.holding = false;

			if (pose === null) {
				role.man.stop(0.3);
			}
		}

		this.actors.hold(role, pose !== null, this.motions[motion] ? motion : null, {hold: true, fade: 0.25, ...part}, 0.3);
	}

	private readonly lighter: WeakMap<Costume, Costume> = new WeakMap();
	/** Once somebody is near who wears it (#1194) */
	public robe: Opened | null = null;

	/** Sex and age of each look */
	public get bodies(): {sex: string; age: number}[] {
		return this.people.models;
	}

	public getBones(look: number): PartmoorPerson['bones'] {
		return this.people.models[look].bones;
	}

	/**
	 * One of the people of the island (#1194)
	 * @param pose one of `FolkPoses`, over and over, or null. `isWalking`: only the arms do it
	 * @param start where in its round it begins, 0 to 1. `shift`: seconds into it
	 */
	public putFolk(who: object, look: number, dress: FolkDress, place: Place, pose: string | null, isWalking: boolean, start: number, shift: number): PartmoorMan {
		const role = this.put(who, 'living', this.people.models[look], 'plain', look, place);
		const {man} = role;

		if (dress.wear && this.robe && this.people.models[look].undress) {
			this.wearRobe(role, look, dress);
		} else {
			role.costume = this.lighten(role.costume);
		}

		this.keepPose(role, pose, isWalking, start, shift);

		return man;
	}

	/** One of `FolkPoses` over and over, or what the legs say */
	private keepPose(role: Role, pose: string | null, isWalking: boolean, start: number, shift: number): void {
		const {man} = role;
		const motion = pose && this.motions[folkMotion(pose)];
		const doing = motion ? `${pose} ${isWalking}` : null;
		// what it plays and how far it is; the part has no round of its own
		const playing = man as PartmoorMan & {once?: {t: number}};

		if (role.doing !== doing) {
			// whoever comes into sight is at it already
			const fade = role.doing === undefined ? 0.01 : 0.6;

			role.doing = doing;

			if (motion) {
				man.play(motion.name, {hold: true, fade, legs: !isWalking});
				playing.once.t = (start * motion.seconds + shift) % motion.seconds;
			} else {
				man.stop(fade);
			}
		} else if (motion && playing.once) {
			playing.once.t %= motion.seconds;
		}
	}

	/** Without its finest body: where fifty stand around, the next one does for those close by, and the last for everybody else */
	private lighten(costume: Costume): Costume {
		if (!costume.farther || costume.farther.length < 2) {
			return costume;
		}

		if (!this.lighter.has(costume)) {
			this.lighter.set(costume, {...costume, mesh: costume.farther[0], farther: costume.farther.slice(1)});
		}

		return this.lighter.get(costume);
	}

	/** Instead of the clothes: what shows of the body, and the robe with the same bones */
	private wearRobe(role: Role, look: number, {wear, isBald}: FolkDress): void {
		const person = this.people.models[look];
		const [body, robe] = [`robed ${isBald} ${look}`, `robe ${wear} ${look}`];

		if (!this.costumes.has(body)) {
			this.costumes.set(body, this.lighten(person.undress(isBald)));
		}

		if (!this.costumes.has(robe)) {
			this.costumes.set(robe, wearRobe(this.robe, person.bones, wear));
		}

		role.costume = this.costumes.get(body);
		role.worn = this.costumes.get(robe);
	}

	/** Laying the face on the skin takes long, too long for a frame: made for every look before the game starts (#970), by `fit` away from the frames (#1052) */
	public async prepareFaces(pace: () => Promise<void>, fit?: FitFace): Promise<void> {
		for (let look = 0; look < this.people.models.length; look++) {
			if (fit && this.people.scared) {
				// without it the face is made here, as before
				await fitFaceAway(this.people.models[look], fit).catch(e => console.warn('A face is made in a frame', e));
			}

			this.getFace(look);
			await pace();
		}
	}

	private getFace(look: number): Costume | undefined {
		if (!this.people.scared) {
			return undefined;
		}

		const key = `face ${look}`;
		let costume = this.costumes.get(key);

		if (!costume) {
			costume = {
				mesh: measure('驚嚇的臉', () => scaredFaceOf(this.people.models[look])),
				picture: this.people.scared,
				isOnSkin: true
			};
			this.costumes.set(key, costume);
		}

		return costume;
	}

	/** Goes down and gets up again as one of the dead, after `putDead` of the same frame */
	public playTurning(who: object): void {
		this.deadRoles.get(who)?.man.play('Turn', {fade: 0.12});
	}

	private showArm(role: Role, arms?: ArmLook): void {
		const isShowing = Boolean(arms?.isShowing);
		const motion = isShowing ? `ShowArm${armBone(arms.hurt)}` : null;

		// younger than the other motions: without it the arm just hangs
		this.actors.hold(role, isShowing, this.people.motions[motion] ? motion : null, {legs: false, fade: 0.45}, 0.5);
	}

	/** @param wait seconds until it can bite again: when that starts anew without a blow, it has just bitten */
	public putDead(who: object, look: number, place: Place, wait: number, hits: number, goal: Eye | null, tint: number = 0): void {
		const role = this.put(who, 'dead', this.people.models[look], `dead ${tint}`, look, place);

		if (wait > (role.wait ?? wait) + 0.5 && hits === role.hits) {
			role.man.play('ZBite', {legs: false, fade: 0.1});
		} else if (!(role.man as PartmoorMan & {playing: string | null}).playing) {
			const now = performance.now();

			if (role.jerk !== undefined && now > role.jerk) {
				role.man.play('ZTwitch', {legs: false, fade: 0.08});
			}

			if (role.jerk === undefined || now > role.jerk) {
				role.jerk = now + 2500 + Math.random() * 4000;
			}
		}

		this.deadRoles.set(who, role);
		role.wait = wait;
		role.hits = hits;
		role.man.look = goal;
	}

	/** One of the dead on a scooter (#787): the same body and clothes as on foot, sat down, the fingers round the grips */
	public putRider(who: object, look: number, place: Saddle, tint: number = 0): void {
		const person = this.people.models[look];
		const role = this.put(who, 'dead', person, `dead ${tint}`, look, place);
		const key = `rider ${tint} ${look}`;
		let costume = this.costumes.get(key);

		if (!costume) {
			costume = {...role.costume, mesh: {...role.costume.mesh, position: closeHands(person)}};
			this.costumes.set(key, costume);
		}

		role.costume = costume;
		role.worn = undefined;
		role.man.look = null;
		this.riders.push({role, person, place});
	}

	/** The player on two wheels, seen from behind (#1408): the same body and clothes that are thrown off. False until it can be drawn */
	public putPlayerRider(who: object, hero: HeroBody | null, look: number, place: Saddle): boolean {
		const body = hero ?? this.people.models[look];
		const person = {...body, tall: body.tall ?? 1} as unknown as PartmoorPerson;

		this.putPlayer(who, hero, look, place);

		const role = this.player;
		const key = hero ? 'rider hero' : `rider plain ${look}`;
		let costume = this.costumes.get(key);

		if (!costume) {
			costume = {...role.costume, mesh: {...role.costume.mesh, position: closeHands(person)}};
			this.costumes.set(key, costume);
		}

		role.costume = costume;
		role.man.look = null;
		this.riders.push({role, person, place});

		return role.man.ready;
	}

	/** Somebody of the player's family, each in their own body */
	public putKin(who: object, body: HeroBody, index: number, place: Place, eyes: Eye | null): void {
		this.put(who, 'living', body, 'kin', index, place).man.look = eyes;
	}

	/** The player's own body */
	public putPlayer(who: object, hero: HeroBody | null, look: number, place: Place, pose: string | null = null): void {
		// the fall says where the body is, until it stands again
		const at = this.doll ? {...place, x: this.doll.man.x, y: this.doll.man.y, z: this.doll.man.z, turn: this.doll.man.turn} : place;
		const role = this.put(who, 'hero', hero ?? this.people.models[look], hero ? 'hero' : 'plain', look, at);

		this.player = role;
		this.playerBones = (hero ?? this.people.models[look]).bones;

		role.worn = hero?.outfit;

		// sat down on the island (#1194), or up again from there
		if (pose || role.doing) {
			this.keepPose(role, pose, false, 0, 0);
		}
	}

	/**
	 * One of the dead is struck down: it falls over and stays there for a while.
	 * @param facing towards where the blow came from, as atan2(dx, dz): the fall is backwards, with the force
	 */
	public fell(who: object, facing?: number): void {
		const man = this.deadRoles.get(who)?.man;

		if (man && facing !== undefined) {
			man.turn = facing;
			(man as PartmoorMan & {yaw: number}).yaw = facing;
		}

		this.actors.fell(who, 'Turn', Fall);
	}

	/**
	 * One of the dead is run into. Call it for one that was put in the frame before
	 * @param push metres per second. `facing` towards where it came from, as atan2(dx, dz). False when there is nobody to throw
	 */
	public runOver(who: object, push: {x: number; y: number; z: number}, facing: number, isDead: boolean, scale: number, phone: boolean): boolean {
		const role = this.deadRoles.get(who);
		const {look, tint} = who as {look: number; tint: number};

		if (!role?.man.ready) {
			return false;
		}

		const moving = this.run.filter(({doll}) => doll?.state === 'falling' || doll?.state === 'rising').length;
		let doll: PartmoorDoll = null;

		if (moving < (phone ? PhoneDolls : DeskDolls)) {
			doll = this.dolls.fall(role.man, {push, height: 0.9});
		} else {
			role.man.turn = facing;
			(role.man as PartmoorMan & {yaw: number}).yaw = facing;
			role.man.play('Turn', Fall);
		}

		role.man.look = null;
		this.run.push({who, role, doll, scale: scale, body: this.people.models[look], clothes: `dead ${tint}`, look, isDead, age: 0});

		if (this.run.length > MostBodies) {
			this.forgetRun(0);
		}

		return true;
	}

	private forgetRun(index: number): void {
		const {doll} = this.run[index];

		if (doll) {
			this.dolls.release(doll.man);
		}

		this.run.splice(index, 1);
	}

	/** Everyone run over is gone */
	public clearRun(): void {
		while (this.run.length > 0) {
			this.forgetRun(0);
		}

		this.gotUp.length = 0;
	}

	public update(deltaTime: number, eye: Eye): void {
		for (const run of this.run) {
			const {x, y, z, turn} = run.role.man;
			run.age += deltaTime;
			run.role = this.put(run.who, 'dead', run.body, run.clothes, run.look, {x, y, z, turn, scale: run.scale});
		}

		this.actors.near = PeopleDetail.near;
		this.actors.update(deltaTime, eye);
		// writes over the motion of whoever is down
		this.dolls.update(deltaTime);
		this.settleRun();
		this.seatRiders();

		const man = this.player?.man;

		// thrown, one holds nothing
		if (this.playerGunPose && !this.doll && man?.ready) {
			this.playerGun = holdGun(man, this.playerGunPose);
		}
	}

	private seatRiders(): void {
		for (const {role: {man}, person, place} of this.riders) {
			if (!man.ready) {
				continue;
			}

			// a few dozen sums: no need to keep one for every lean
			let pose = place.over === undefined ? this.ridingPoses.get(person.bones) : getMotorcyclePose(person, place.over);

			if (!pose) {
				pose = getRidingPose(person);
				this.ridingPoses.set(person.bones, pose);
			}

			// no step of its own: it is where the scooter is
			Object.assign(man, {x: place.x, y: place.y, z: place.z});
			sitAsRider(man, {bones: person.bones, tracks: pose.tracks}, place.pitch, place.lean);
		}
	}

	private settleRun(): void {
		for (let i = this.run.length - 1; i >= 0; i--) {
			const {who, role, doll, isDead, age, scale} = this.run[i];
			const {man} = role;

			if (isDead) {
				const lain = doll ? (doll.state === 'lying' ? doll.time : 0) : age;
				man.y -= Math.min(1, Math.max(0, lain - DeadFor) / SinkSeconds) * SinkDepth * scale;

				if (lain > DeadFor + SinkSeconds) {
					this.forgetRun(i);
				}

				continue;
			}

			if (doll?.state === 'lying' && doll.time > UpAfter) {
				doll.rise();
			} else if (doll ? doll.state === 'up' : age > SimpleUpAfter) {
				if (!doll) {
					man.stop(0.4);
				}

				this.gotUp.push({who, x: man.x, z: man.z, turn: man.turn});
				this.forgetRun(i);
			}
		}
	}

	/**
	 * The player is thrown, after `putPlayer` and `update` of the same frame
	 * @param push metres per second. `height`: metres above the feet where it hits
	 */
	public throwPlayer(push: {x: number; y: number; z: number}, height: number): PartmoorDoll | null {
		if (!this.player?.man.ready) {
			return null;
		}

		sitOnScooter(this.player.man, this.playerBones);
		this.doll = this.dolls.fall(this.player.man, {push, height, velocity: {x: 0, y: 0, z: 0}});

		return this.doll;
	}

	/** On its feet: the body goes with the steps again */
	public endThrow(): void {
		if (this.doll) {
			this.dolls.release(this.doll.man);
			this.doll.man.ready = false;
			this.doll = null;
		}
	}

	private put(who: object, style: string, body: PersonBody | HeroBody, clothes: string, look: number, place: Place): Role {
		const costume = this.getCostume(body, clothes, look);
		const role = this.actors.put(who, {bones: body.bones, style, place, tall: 'tall' in body ? body.tall : 1});

		role.costume = costume;

		return role;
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

		if (!costume && 'dress' in body && body.dress) {
			costume = body.dress(clothes);
			this.costumes.set(key, costume);
		} else if (!costume) {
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
