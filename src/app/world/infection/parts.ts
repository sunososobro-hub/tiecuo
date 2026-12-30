import type {InfectionPlace} from "./InfectionGame";
import type Near from "./near";
import type Cast from "../people/Cast";
import type {DriveState, VehicleSpec} from "../../vehicles/drive";
import type {Dead} from "../../../lib/game/dead";
import type {Home} from "../../../lib/game/hiding";
import {Human, Hunter, Infection, InfectionWorld, Rules, Turned} from "../../../lib/game/infection";
import type {Cry} from "../../../lib/game/screams";
import type {Hole} from "../../../lib/game/tongue";
import Bite from "./Bite";
import DoorBash from "./DoorBash";
import Hiders from "./Hiders";
import HunterEarsView from "./HunterEars";
import HunterEyeView from "./HunterEye";
import LeapView from "./Leap";
import Pounce from "./Pounce";
import RivalBite from "./RivalBite";
import RunOver from "./RunOver";
import Swing from "./Swing";
import Tongue from "./Tongue";
import Unstuck from "./Unstuck";
import Warp from "./Warp";
import WayIn from "./WayIn";
import WindowBreak from "./WindowBreak";
import ZombieMoves from "./ZombieMoves";

/**
 * What one move tells the others about the player: each is set by the move that knows, in its constructor, and stays as it is
 * here when that move is not on the list
 */
export interface InfectionBody {
	/** Not on a wall, on a roof or half way through a window */
	isOnFoot(): boolean;
	/** On a wall or half way through a window */
	isClimbing(): boolean;
	/** In the air or on somebody */
	isLeaping(): boolean;
	/** On the way to somewhere else on the map */
	isGoing(): boolean;
	/** How fast the legs are, as a share of the usual run */
	pace(): number;
	/** Whom the arrow leads to before whoever is nearest, or null */
	lead(): {x: number; z: number} | null;
	/** The bite button at the window in reach: what it is called and what it does, or null */
	window(): {label: string; go(step: InfectionStep): void} | null;
	/** The broken windows, which the tongue goes through */
	holes: Hole[];
	/** Whoever hides near there does not stay to be found */
	flush(at: {x: number; z: number}, scale: number): void;
	cry(cry: Cry, at: {x: number; z: number; look: number}, scale: number): void;
	/** The houses near by with somebody in them */
	heard(at: {x: number; z: number}, scale: number): Home[];
}

export const createBody = (): InfectionBody => ({
	isOnFoot: () => true, isClimbing: () => false, isLeaping: () => false, isGoing: () => false, pace: () => Rules.playerShare,
	lead: () => null, window: () => null, holes: [], flush: (): void => {}, cry: (): void => {}, heard: () => []
});

/** What a move gets to work with, for the whole game */
export interface InfectionKit {
	place: InfectionPlace;
	/** The player's own body */
	me: Dead;
	body: InfectionBody;
	say(text: string, seconds: number): void;
	/** Somebody was turned, by the player or by one of the others */
	struck(turned: Turned, scale: number, isMine: boolean, isBloody?: boolean): void;
}

/** One step of the game */
export interface InfectionStep {
	game: Infection;
	near: Near;
	/** Where the player is and looks */
	hunter: Hunter;
	/** Its `scale` is that of the map */
	world: InfectionWorld;
	seconds: number;
	isRiding: boolean;
	/** The scooter or car being driven, null when it does not go */
	driven: {pose: DriveState; spec: VehicleSpec} | null;
	/** The houses are there and people among them. `game.isOver` is asked for apart: it may come in the middle of a step */
	isReady: boolean;
}

/** One thing the dead can do, in a file of its own. All of it is optional. How to add one: docs/zombie-town.md */
export interface InfectionPart {
	/** First in a step, before anybody has moved: what is in reach */
	look?(step: InfectionStep): void;
	/** The bite button, asked from the top of the list down until one says true: that one has taken it */
	press?(step: InfectionStep): boolean;
	/** What the bite button is called when this would take it, else null */
	label?(step: InfectionStep): string | null;
	/** Right after the bite button, only while there are people: what the player does by other means */
	act?(step: InfectionStep): void;
	/** After that: what one's own do by themselves, before everybody moves */
	others?(step: InfectionStep): void;
	/** After everybody has moved */
	update?(step: InfectionStep): void;
	/** With the people of this frame */
	draw?(scale: number): void;
	/** Draws one of the living it has hold of, `y` the height of the ground; false for anybody else */
	drawHuman?(cast: Cast, human: Human, y: number | null, scale: number): boolean;
	/** The player's teeth or tongue found somebody */
	found?(): void;
	/** Taken elsewhere from the big map (#904): what was begun here is over */
	leave?(): void;
	/** Nothing is played just now: buttons and marks away */
	hide?(): void;
	/** Its words in the sentence at the start, for a keyboard and for fingers */
	help?: {keys?: string; touch?: string};
}

/**
 * One line for each: its name, and the file that does it. To add, swap or take out a move, change its line here and its file,
 * not `InfectionGame.ts`. Put a new one beside its like, not at the end: two at the end collide when merged.
 * The order counts: who has `press` is asked from the top down (held fast in `parts.test.ts`)
 */
export const InfectionParts: [string, new (kit: InfectionKit) => InfectionPart][] = [
	// before the tongue: nothing is shot on the way
	['跳過去', Warp],
	['咬對手', RivalBite],
	['咬', Bite],
	['舌頭', Tongue],
	['撞門', DoorBash],
	['爬牆', ZombieMoves],
	['破窗', WindowBreak],
	['指路', WayIn],
	// takes whatever is left
	['揮空', Swing],
	['脫困', Unstuck],
	['獵人眼', HunterEyeView],
	['翻找', Hiders],
	// after the hiders: who has just left a house is not heard in it
	['獵人耳', HunterEarsView],
	['飛撲', LeapView],
	['開車撞人', RunOver],
	['追擊', Pounce]
];

/** The bite button went down: the first that has a use for it takes it */
export function press(parts: InfectionPart[], step: InfectionStep): void {
	parts.some(part => part.press?.(step));
}

/** What the bite button is called now */
export function getLabel(parts: InfectionPart[], step: InfectionStep): string | null {
	for (const part of parts) {
		const label = part.label?.(step) ?? null;

		if (label !== null) {
			return label;
		}
	}

	return null;
}

/** The words of all of them for the start, in the order of the list */
export function getHelp(parts: InfectionPart[], isTouch: boolean): string[] {
	return parts.map(({help}) => isTouch ? help?.touch : help?.keys).filter(Boolean);
}
