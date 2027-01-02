import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import {canBash, isWayOpen} from "../interiors/doors";

/** Somebody this near behind a wall: the way in is told, metres */
const Near = 8;
/** Seconds before the same line is said again */
const Again = 10;

export const WayInWords = {
	wall: '人在牆後：找門撞開，或靠到窗邊破窗',
	door: (isTouch: boolean): string => isTouch ? '按「撞門」撞開它' : '按左鍵撞開門',
	window: (label: string, isTouch: boolean): string => isTouch ? `按「${label}」進去` : `按左鍵${label}進去`
};

/** How to get at somebody inside a house, said when the arrow leads to a wall (#992) */
export default class WayIn implements InfectionPart {
	private rest: number = 0;
	private said: string | null = null;

	public constructor(private readonly kit: InfectionKit) {
	}

	/** Takes nothing: a blow at the bare wall is only answered in words */
	public press(step: InfectionStep): boolean {
		const words = this.words(step);

		if (words === WayInWords.wall) {
			this.kit.say(words, 3);
		}

		return false;
	}

	public update(step: InfectionStep): void {
		this.rest -= step.seconds;
		const words = this.words(step);

		if (words && (words !== this.said || this.rest <= 0)) {
			this.said = words;
			this.rest = Again;
			this.kit.say(words, 3);
		}
	}

	/** What helps here, or null when the way to the nearest of the living is open or nobody is near */
	private words({game, hunter, world, isRiding}: InfectionStep): string | null {
		if (game.isOver || isRiding || this.kit.body.isLeaping()) {
			return null;
		}

		const {x, z} = hunter;
		const far = Near * world.scale;
		const isBehindWall = game.humans.some(one => !one.held && Math.hypot(one.x - x, one.z - z) < far && !world.canSee(hunter, one));

		if (!isBehindWall) {
			return null;
		}

		const {controls} = this.kit.place;
		const {x: px, z: pz} = controls.personPosition;

		// in a house already: nobody is sent out to look for a way in (#1313)
		if (controls.collision.isIndoors(px, pz, controls.feetHeight)) {
			return null;
		}

		const isTouch = window.matchMedia('(pointer: coarse)').matches;
		const handle = controls.collision.findHandle(px, pz, controls.feetHeight);

		// the door at hand stands open: nothing is left to break
		if (handle && isWayOpen(handle.door)) {
			return null;
		}

		if (handle && canBash(handle)) {
			return WayInWords.door(isTouch);
		}

		const opening = this.kit.body.window();

		return opening ? WayInWords.window(opening.label, isTouch) : WayInWords.wall;
	}
}
