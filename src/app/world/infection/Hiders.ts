import getActionDock from "../story/ActionDock";
import type Cast from "../people/Cast";
import type ControlsSystem from "~/app/systems/ControlsSystem";
import type {Human, Infection, InfectionWorld} from "../../../lib/game/infection";
import {createHiding, Hider, Places, reachable, search, slipAway, Spot, spotKey, updateHiding} from "../../../lib/game/hiding";
import {createScreams, Cry} from "../../../lib/game/screams";

/** How far the feet of one under a bed stick out beyond its foot, metres from the middle of the bed */
const FeetOut = 1.45;
/** A window this near to a hiding place is one of its house, metres */
const InTheHouse = 12;
/** How often the furniture is looked through, seconds */
const LookEvery = 0.5;

/** The living in the furniture (#773): who hides where, the search button, the clues, the screams and how they are drawn */
export default class Hiders {
	private readonly hiding = createHiding();
	private readonly screams = createScreams();
	private spots: Spot[] = [];
	private wait: number = 0;
	private wantsSearch: boolean = false;
	private time: number = 0;

	public constructor(
		private readonly controls: ControlsSystem,
		private readonly findSpots: () => Spot[],
		private readonly isFemale: (look: number) => boolean,
		private readonly say: (text: string, seconds: number) => void
	) {
	}

	public hide(): void {
		getActionDock().hide('J');
	}

	/** Glass breaks (#770): whoever hides near it does not stay to be found */
	public flush(at: {x: number; z: number}, scale: number): void {
		for (const {spot, phase} of [...this.hiding.hiders]) {
			if (phase === 'hidden' && Math.hypot(spot.x - at.x, spot.z - at.z) <= InTheHouse * scale) {
				const found = search(this.hiding, spot);

				if (found) {
					this.cry('found', found.human, scale);
					this.say('屋裡有人嚇得往外逃！', 2);
				}
			}
		}
	}

	public cry(cry: Cry, at: {x: number; z: number; look: number}, scale: number): void {
		const name = this.screams(cry, this.isFemale(at.look), this.time);

		if (name) {
			this.play(name, at, scale, 1);
		}
	}

	private play(name: string, {x, z}: {x: number; z: number}, scale: number, volume: number): void {
		this.controls.playVoices([{name, x, z, volume}], scale);
	}

	public update(
		game: Infection, me: {x: number; z: number; yaw: number}, world: InfectionWorld, seconds: number, isHunting: boolean
	): void {
		const {scale} = world;
		const feet = this.controls.feetHeight;
		this.time += seconds;
		this.wait -= seconds;

		if (this.wait <= 0) {
			this.wait = LookEvery;
			this.spots = this.findSpots();
		}

		if (isHunting) {
			slipAway(this.hiding, game, this.spots, me, world, seconds);
		}

		const spot = isHunting ? reachable(this.spots, me, feet, world, this.hiding.searched) : null;
		getActionDock().show('J', spot ? Places[spot.kind].ask : null, () => {
			this.wantsSearch = true;
		});

		if (this.wantsSearch && spot) {
			const found = search(this.hiding, spot);
			this.controls.pushFightFov();
			this.controls.playFight(['thud']);

			if (found) {
				this.startle(found, me, scale);
			} else {
				this.say('裡面是空的。', 1.5);
			}
		}

		this.wantsSearch = false;

		for (const {kind, hider} of updateHiding(this.hiding, game, me, world, seconds)) {
			if (kind === 'breath') {
				this.play('mask_breath', hider.spot, scale, 1);
			} else if (kind === 'shake') {
				this.play('shuffle', hider.spot, scale, 0.9);
			} else if (kind === 'fled') {
				this.cry('chase', hider.human, scale);
			}
		}

		this.controls.shaking.clear();

		for (const {spot: at, shaking} of this.hiding.hiders) {
			if (shaking > 0) {
				this.controls.shaking.set(spotKey(at), Math.sin(shaking * 45) * 0.05);
			}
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
		this.say('找到一個！', 2);
	}

	/** Draws one of the living who is held by a hiding place; false for anybody else */
	public draw(cast: Cast, human: Human, scale: number): boolean {
		const hider = human.held && this.hiding.hiders.find(one => one.human === human);

		if (!hider) {
			return false;
		}

		const {spot, phase} = hider;
		const place = {x: human.x, y: spot.floor, z: human.z, turn: human.heading, scale};

		if (phase !== 'hidden') {
			// dragged out on the back, then the arms go up, then away on the seat
			const pose = phase === 'dragged' ? 'lie' : phase === 'shock' ? 'shield' : 'scoot';
			cast.putSurvivor(human, human.look, place, pose, true);
		} else if (spot.kind === 'bed') {
			// only the feet stick out
			const far = FeetOut * scale;
			cast.putSurvivor(human, human.look, {
				...place, x: spot.x + Math.sin(spot.heading) * far, z: spot.z + Math.cos(spot.heading) * far, turn: spot.heading
			}, 'lie', true);
		} else if (spot.kind === 'table') {
			cast.putSurvivor(human, human.look, place, 'duck', true);
		}

		return true;
	}
}
