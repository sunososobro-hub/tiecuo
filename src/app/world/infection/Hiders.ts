import getActionDock from "../story/ActionDock";
import type Cast from "../people/Cast";
import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import type {Human} from "../../../lib/game/infection";
import {createHiding, Hider, openShare, Places, reachable, runHome, search, sideOf, slipAway, Spot, spotKey, stepRunners, updateHiding, vaultHeight} from "../../../lib/game/hiding";
import {Lids} from "../../../lib/game/lids";
import {createScreams, Cry} from "../../../lib/game/screams";
import {heard} from "../../../lib/game/hunterEars";

/** A window this near to a hiding place is one of its house, metres */
const InTheHouse = 12;
/** How often the furniture is looked through, seconds */
const LookEvery = 0.5;
/** A door or shutter that somebody ran in at stands open so long, seconds */
const DoorOpen = 2;

/** The living in the furniture (#773): who hides where, the search button, the clues, the screams and how they are drawn */
export default class Hiders implements InfectionPart {
	private readonly hiding = createHiding();
	private readonly screams = createScreams();
	private spots: Spot[] = [];
	private wait: number = 0;
	private wantsSearch: boolean = false;
	/** Places opened by the fright of breaking glass, not by the player */
	private readonly flushed: Set<string> = new Set();
	private time: number = 0;
	private readonly doors: {leaf: {isOpen: boolean}; left: number}[] = [];

	private readonly controls: InfectionKit['place']['controls'];

	public constructor(private readonly kit: InfectionKit) {
		this.controls = kit.place.controls;
		Object.assign(kit.body, {
			flush: (at, scale) => this.flush(at, scale),
			cry: (cry, at, scale) => this.cry(cry, at, scale),
			// for the hunter's ears (#864)
			heard: (at, scale) => heard(this.hiding, at, scale)
		} as Partial<InfectionKit['body']>);
	}

	/** The door or shutter gone in at opens, and shuts again behind. Its lock stays: the player bashes it in (#810) */
	private open({x, z}: {x: number; z: number}): void {
		const door = this.controls.collision?.findDoor(x, z);

		const leaf = door && (door.shutter ?? door.state);

		if (leaf && !leaf.isOpen) {
			leaf.isOpen = true;
			this.doors.push({leaf, left: DoorOpen});
		}
	}

	private shutDoors(seconds: number): void {
		for (let i = this.doors.length - 1; i >= 0; i--) {
			const one = this.doors[i];
			one.left -= seconds;

			if (one.left <= 0) {
				one.leaf.isOpen = false;
				this.doors.splice(i, 1);
			}
		}
	}

	public hide(): void {
		getActionDock().hide('J');
	}

	/** Glass breaks (#770): whoever hides near it does not stay to be found */
	private flush(at: {x: number; z: number}, scale: number): void {
		for (const {spot, phase} of this.hiding.hiders) {
			const key = spotKey(spot);

			if (phase === 'hidden' && !this.hiding.searched.has(key) && Math.hypot(spot.x - at.x, spot.z - at.z) <= InTheHouse * scale) {
				search(this.hiding, spot, sideOf(spot, at));
				this.flushed.add(key);
			}
		}
	}

	private cry(cry: Cry, at: {x: number; z: number; look: number}, scale: number): void {
		const name = this.screams(cry, this.kit.place.isFemale(at.look), this.time);

		if (name) {
			this.play(name, at, scale, 1);
		}
	}

	private play(name: string, {x, z}: {x: number; z: number}, scale: number, volume: number): void {
		this.controls.playVoices([{name, x, z, volume}], scale);
	}

	public update({game, hunter: me, world, seconds, isRiding, isReady}: InfectionStep): void {
		const isHunting = isReady && !game.isOver && !isRiding;
		const {scale} = world;
		const feet = this.controls.feetHeight;
		this.time += seconds;
		this.wait -= seconds;
		this.shutDoors(seconds);

		if (this.wait <= 0) {
			this.wait = LookEvery;
			this.spots = this.kit.place.findSpots();
		}

		if (isHunting) {
			runHome(this.hiding, game, this.spots, me, world);

			for (const {door} of stepRunners(this.hiding, me, world, seconds)) {
				this.open(door);
			}

			slipAway(this.hiding, game, this.spots, me, world, seconds);
		}

		const spot = isHunting ? reachable(this.spots, me, feet, world, this.hiding.searched) : null;
		getActionDock().show('J', spot ? Places[spot.kind].ask : null, () => {
			this.wantsSearch = true;
		});

		if (this.wantsSearch && spot) {
			search(this.hiding, spot, sideOf(spot, me));
			this.controls.pushFightFov();
			this.controls.playFight(['thud']);

			// what has doors creaks as it opens (#781). No wardrobe of its own yet: the house door's creak
			if (spot.kind === 'wardrobe' || spot.kind === 'cupboard' || spot.kind === 'locker') {
				this.controls.playDoorSound('door_creak');
			}
		}

		this.wantsSearch = false;

		for (const event of updateHiding(this.hiding, game, me, world, seconds)) {
			if (event.kind === 'opened') {
				this.opened(event.hider, me, scale);
			} else if (event.kind === 'breath') {
				this.play('mask_breath', event.hider.spot, scale, 1);
			} else if (event.kind === 'shake') {
				this.play('shuffle', event.hider.spot, scale, 0.9);
			} else if (event.kind === 'fled') {
				this.cry('chase', event.hider.human, scale);
			}
		}

		this.controls.shaking.clear();

		for (const {spot: at, shaking} of this.hiding.hiders) {
			if (shaking > 0) {
				this.controls.shaking.set(spotKey(at), Math.sin(shaking * 45) * 0.05);
			}
		}

		this.controls.opened.clear();

		for (const [key, {side}] of this.hiding.opening) {
			this.controls.opened.set(key, {share: openShare(this.hiding, key), side});
		}
	}

	private opened(found: Hider | null, me: {x: number; z: number; yaw: number}, scale: number): void {
		if (!found) {
			this.kit.say('裡面是空的。', 1.5);
		} else if (this.flushed.has(spotKey(found.spot))) {
			this.cry('found', found.human, scale);
			this.kit.say('屋裡有人嚇得往外逃！', 2);
		} else {
			this.startle(found, me, scale);
		}
	}

	/** The fright of finding somebody: the view swings on to them, and they scream */
	private startle({human, spot}: Hider, me: {x: number; z: number; yaw: number}, scale: number): void {
		// where they end up, in front of the piece
		const x = spot.x + Math.sin(spot.heading) * Places[spot.kind].out * scale, z = spot.z + Math.cos(spot.heading) * Places[spot.kind].out * scale;
		const turn = Math.atan2(z - me.z, x - me.x) - me.yaw;
		this.controls.turnView(Math.atan2(Math.sin(turn), Math.cos(turn)), 0);
		this.controls.jolt(1);
		this.cry('found', human, scale);
		this.kit.say('找到一個！', 2);
	}

	/** Draws one of the living who is held by a hiding place; false for anybody else */
	public drawHuman(cast: Cast, human: Human, _: number | null, scale: number): boolean {
		if (human.held === 'enter') {
			const runner = this.hiding.runners.find(one => one.human === human);

			if (runner) {
				cast.putSurvivor(human, human.look, {x: human.x, y: runner.spot.floor, z: human.z, turn: human.heading, scale}, null, true);

				return true;
			}
		}

		const bolter = human.held === 'enter' && this.hiding.bolting.find(one => one.human === human);

		if (bolter) {
			const y = bolter.spot.floor + vaultHeight(bolter);
			cast.putSurvivor(human, human.look, {x: human.x, y, z: human.z, turn: human.heading, scale}, null, true);

			return true;
		}

		const hider = human.held && this.hiding.hiders.find(one => one.human === human);

		if (!hider) {
			return false;
		}

		const {spot, phase} = hider;
		const place = {x: human.x, y: spot.floor, z: human.z, turn: human.heading, scale};
		const share = openShare(this.hiding, spotKey(spot));

		if (phase !== 'hidden') {
			// dragged out on the back, then the arms go up, then away on the seat
			const pose = phase === 'dragged' ? 'lie' : phase === 'shock' || human.upright ? 'shield' : 'scoot';
			cast.putSurvivor(human, human.look, place, pose, true);
		} else if (share > 0 || spot.kind === 'bed') {
			// seen once it opens; of one under a bed the feet stick out before
			const {man: [x, my, mz], pose, size = 1, rise = 0, aside = 0} = Lids[spot.kind];
			const mx = x + aside * share * (this.hiding.opening.get(spotKey(spot))?.side ?? 0);
			const c = Math.cos(spot.heading), s = Math.sin(spot.heading);
			cast.putSurvivor(human, human.look, {
				x: spot.x + (mx * c + mz * s) * scale,
				y: spot.floor + (my + rise * (1 - share)) * scale,
				z: spot.z + (mz * c - mx * s) * scale,
				turn: spot.heading, scale: scale * size
			}, pose, share > 0);
		}

		return true;
	}
}
