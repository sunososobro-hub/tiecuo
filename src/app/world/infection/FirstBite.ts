// Getting somebody new to their first bite (#860), and how those out of breath are heard and read
import type InfectHud from "./InfectHud";
import type Near from "./near";
import type ControlsSystem from "~/app/systems/ControlsSystem";
import {EyeLine} from "./createWorld";
import {Human, Hunter, Infection, InfectionWorld, isPanting, isStaggering} from "../../../lib/game/infection";
import {coachStep, coachText, createPuffs, TaughtKey} from "../../../lib/game/firstBite";
import {BestKey} from "../../../lib/game/island";
import {Tuning} from "../../../lib/game/tuning";
import {getGameStorage} from "../../debug";

/** Those out of breath this near are heard and read, metres; so many words at once at the most */
const PantReach = 30;
const MostPuffs = 3;
/** Seconds between two breaths of one who pants */
const PantEvery = 0.75;
/** Radians off straight ahead that are tried for the easy one, the straight one first */
const Aside = [0, 0.25, -0.25, 0.5, -0.5, 0.9, -0.9, 1.6, -1.6, Math.PI];

export interface FirstBitePlace {
	controls: ControlsSystem;
	getHeight(x: number, z: number): number | null;
	project(x: number, y: number, z: number): {x: number; y: number} | null;
}

export default class FirstBite {
	public isCoaching: boolean = false;
	private easy: Human = null;
	private isPlaced: boolean;
	private readonly isTouch: boolean = window.matchMedia('(pointer: coarse)').matches;
	private readonly next = createPuffs();
	private readonly puffs: Map<Human, {text: string; wait: number}> = new Map();

	/** @param isNew a new game, not one taken up again */
	public constructor(private readonly place: FirstBitePlace, private readonly hud: InfectHud, isNew: boolean) {
		this.isPlaced = !isNew;

		try {
			const storage = getGameStorage();
			// one who has finished a game needs no telling
			this.isCoaching = isNew && !storage.getItem(TaughtKey) && !storage.getItem(BestKey);
		} catch (e) {
			this.isCoaching = false;
		}

		hud.onSkip = (): void => this.learned();
	}

	private learned(): void {
		this.isCoaching = false;
		this.hud.coach(null);

		try {
			getGameStorage().setItem(TaughtKey, '1');
		} catch (e) {
			console.warn('Not kept', e);
		}
	}

	/** Puts the easy one ahead of the player, the back turned: call until there is ground for it */
	public settle(near: Near, me: {x: number; z: number}, world: InfectionWorld, looks: number): void {
		if (this.isPlaced) {
			return;
		}

		const {scale} = world;

		for (const turn of Aside) {
			const angle = this.place.controls.walkYaw + turn;
			const far = Tuning.firstBite.ahead * scale;
			const at = {x: me.x + Math.cos(angle) * far, z: me.z + Math.sin(angle) * far};
			const free = world.push(at, at.x, at.z, 0.3 * scale);

			if (world.allows(at.x, at.z) && world.canSee(me, at) && Math.hypot(free.x - at.x, free.z - at.z) < 0.05 * scale) {
				this.easy = near.place(at, Math.floor(Math.random() * looks) % looks);

				if (this.easy) {
					this.isPlaced = true;
					Object.assign(this.easy, {easy: true, mood: 'calm', heading: Math.atan2(at.x - me.x, at.z - me.z), walking: true});
					this.easy.way = this.easy.heading;

					return;
				}
			}
		}
	}

	/** The first one caught: the words and the sound */
	public blood(controls: ControlsSystem): void {
		this.hud.firstBlood();
		// stand-ins from the library until it has a sound of its own for this
		controls.playFight(['thud']);
		controls.playCue('zombie_snarl');
		this.learned();
	}

	public update(game: Infection, me: Hunter, scale: number, seconds: number, isStarted: boolean): void {
		this.coach(game, me, scale, isStarted);
		this.pant(game, me, scale, seconds);
	}

	private coach(game: Infection, me: Hunter, scale: number, isStarted: boolean): void {
		if (!this.isCoaching || !isStarted || game.isOver) {
			return;
		}

		const far = (one: Human): number => Math.hypot(one.x - me.x, one.z - me.z);
		const target = game.humans.includes(this.easy) ? this.easy :
			game.humans.filter(one => one.held !== 'hidden').sort((a, b) => far(a) - far(b))[0];

		if (!target) {
			this.hud.coach(null);
			return;
		}

		const step = coachStep(far(target) / scale);
		this.hud.coach(step, coachText(step, this.isTouch),
			step === 'bite' ? null : Math.atan2(target.z - me.z, target.x - me.x) - me.yaw);
	}

	private pant(game: Infection, me: Hunter, scale: number, seconds: number): void {
		const words: {x: number; y: number; text: string}[] = [];

		const far = (one: Human): number => Math.hypot(one.x - me.x, one.z - me.z);

		// the nearest are read first
		for (const human of [...game.humans].sort((a, b) => far(a) - far(b))) {
			const isStanding = isPanting(human);

			if (human.held || human.down || !(isStanding || isStaggering(human)) || far(human) > PantReach * scale) {
				this.puffs.delete(human);
				continue;
			}

			const puff = this.puffs.get(human) ?? {text: this.next(), wait: 0};
			this.puffs.set(human, puff);
			puff.wait -= seconds;

			if (puff.wait <= 0) {
				puff.wait = isStanding ? PantEvery : PantEvery * 1.4;
				this.place.controls.playVoices([{name: 'mask_breath', x: human.x, z: human.z, volume: 1}], scale);
			}

			const ground = this.place.getHeight(human.x, human.z);
			// bent over, the head is lower
			const high = isStanding ? EyeLine + 0.15 : EyeLine + 0.35;
			const at = ground === null || words.length >= MostPuffs ? null : this.place.project(human.x, ground + high * scale, human.z);

			// on the screen, and not over another one's words
			if (at && at.x > 60 && at.x < window.innerWidth - 60 && at.y > 0 && at.y < window.innerHeight &&
				words.every(other => Math.abs(other.x - at.x) > 150 || Math.abs(other.y - at.y) > 30)) {
				words.push({...at, text: puff.text});
			}
		}

		for (const human of this.puffs.keys()) {
			if (!game.humans.includes(human)) {
				this.puffs.delete(human);
			}
		}

		this.hud.bubbles(words);
	}

	public hide(): void {
		this.hud.coach(null);
		this.hud.bubbles([]);
	}
}
