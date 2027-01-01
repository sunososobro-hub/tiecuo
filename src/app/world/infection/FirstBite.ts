// Getting somebody new to their first bite (#860), and how those out of breath are heard and read
import type InfectHud from "./InfectHud";
import type Near from "./near";
import type ControlsSystem from "~/app/systems/ControlsSystem";
import {EyeLine} from "./createWorld";
import {beginFirstSteps, firstStep, firstWalk} from "./firstSteps";
import {Human, Hunter, Infection, InfectionWorld, isInBite, isPanting, isStaggering} from "../../../lib/game/infection";
import {
	Bitten, coachStep, coachText, createLure, createPuffs, endLure, hasBitten, Lure, Skipped, stepLure, TaughtKey
} from "../../../lib/game/firstBite";
import {BestKey, SavedHunt} from "../../../lib/game/island";
import {getGameStorage} from "../../debug";

/** Those out of breath this near are heard and read, metres; so many words at once at the most */
const PantReach = 30;
const MostPuffs = 3;
/** Seconds between two breaths of one who pants */
const PantEvery = 0.75;

export interface FirstBitePlace {
	controls: ControlsSystem;
	getHeight(x: number, z: number): number | null;
	project(x: number, y: number, z: number): {x: number; y: number} | null;
}

export default class FirstBite {
	public isCoaching: boolean = false;
	private readonly lure: Lure;
	private readonly isTouch: boolean = window.matchMedia('(pointer: coarse)').matches;
	private readonly next = createPuffs();
	private readonly puffs: Map<Human, {text: string; wait: number}> = new Map();

	/** @param saved the game that is taken up again, null for a new one. `isRival`: two are playing, nothing is made easy */
	public constructor(private readonly place: FirstBitePlace, private readonly hud: InfectHud, saved: SavedHunt | null, isRival: boolean) {
		let isFirst = false;

		try {
			const storage = getGameStorage();
			const taught = storage.getItem(TaughtKey);
			// back after leaving without a bite one is still new to it (#918)
			isFirst = !isRival && !hasBitten(taught, storage.getItem(BestKey), saved);
			this.isCoaching = isFirst && taught !== Skipped;
		} catch (e) {
			console.warn('Not known if it is the first', e);
		}

		beginFirstSteps(isRival);
		this.lure = createLure(isFirst, !isRival && (isFirst || !saved));
		hud.onSkip = (): void => this.learned(Skipped);
	}

	/** No bite yet, ever */
	public get isFirst(): boolean {
		return this.lure.isFirst;
	}

	private learned(how: string): void {
		this.isCoaching = false;
		this.hud.coach(null);

		try {
			getGameStorage().setItem(TaughtKey, how);
		} catch (e) {
			console.warn('Not kept', e);
		}
	}

	/** Somebody easy to catch ahead of the player, and another when that one comes to nothing: call it in every step */
	public settle(near: Near, game: Infection, me: Hunter, world: InfectionWorld, looks: number, seconds: number): void {
		const before = this.lure.easy;
		stepLure(this.lure, game, near, me, world, looks, at => {
			const ground = this.place.getHeight(at.x, at.z);
			const seen = ground === null ? null : this.place.project(at.x, ground + EyeLine * world.scale, at.z);

			return Boolean(seen) && seen.x > 0 && seen.x < window.innerWidth && world.canSee(me, at);
		}, seconds);

		if (before && this.lure.easy !== before) {
			firstStep('refill');
		}
	}

	/** The first one caught: the words and the sound */
	public blood(controls: ControlsSystem, game: Infection): void {
		endLure(this.lure, game);
		this.hud.firstBlood();
		// stand-ins from the library until it has a sound of its own for this
		controls.playFight(['thud']);
		controls.playCue('zombie_snarl');
		this.learned(Bitten);
	}

	public update(game: Infection, me: Hunter, world: InfectionWorld, seconds: number, isStarted: boolean): void {
		if (isStarted && !game.isOver) {
			this.track(game, me, world);
		}

		this.coach(game, me, world, isStarted);
		this.pant(game, me, world.scale, seconds);
	}

	/** What is counted before the first bite (#1295), with the lessons or without */
	private track(game: Infection, me: Hunter, world: InfectionWorld): void {
		firstWalk(me.x, me.z, world.scale);

		if (!this.isCoaching) {
			firstStep('nocoach');
		}

		if (game.humans.some(one => one.held !== 'hidden' && isInBite(game, me, one, world))) {
			firstStep('near');
		}
	}

	private coach(game: Infection, me: Hunter, world: InfectionWorld, isStarted: boolean): void {
		if (!this.isCoaching || !isStarted || game.isOver) {
			return;
		}

		const far = (one: Human): number => Math.hypot(one.x - me.x, one.z - me.z);
		const target = game.humans.includes(this.lure.easy) ? this.lure.easy :
			game.humans.filter(one => one.held !== 'hidden').sort((a, b) => far(a) - far(b))[0];

		if (!target) {
			this.hud.coach(null);
			return;
		}

		firstStep('coach');
		const step = coachStep(far(target) / world.scale, isInBite(game, me, target, world));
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
