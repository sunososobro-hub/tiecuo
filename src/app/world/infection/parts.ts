import type {InfectionPlace} from "./InfectionGame";
import type ZombieMoves from "./ZombieMoves";
import type {Dead} from "../../../lib/game/dead";
import type {Hunter, Infection, InfectionWorld, Turned} from "../../../lib/game/infection";
import type {Cry} from "../../../lib/game/screams";
import Bite from "./Bite";
import DoorBash from "./DoorBash";
import HunterEyeView from "./HunterEye";
import RivalBite from "./RivalBite";
import Swing from "./Swing";
import Tongue from "./Tongue";
import Unstuck from "./Unstuck";
import WindowBreak from "./WindowBreak";

/** What a move gets to work with, for the whole game */
export interface InfectionKit {
	place: InfectionPlace;
	/** The player's own body */
	me: Dead;
	/** Walls, roofs and windows */
	moves: ZombieMoves;
	say(text: string, seconds: number): void;
	/** Whoever hides near there does not stay to be found */
	flush(at: {x: number; z: number}, scale: number): void;
	cry(cry: Cry, at: {x: number; z: number; look: number}, scale: number): void;
	/** Somebody was turned, by the player or by one of the others */
	struck(turned: Turned, scale: number, isMine: boolean, isBloody?: boolean): void;
	/** In a leap, or on the way to somewhere else: nothing can be begun */
	isCaught(): boolean;
}

/** One step of the game */
export interface InfectionStep {
	game: Infection;
	/** Where the player is and looks */
	hunter: Hunter;
	/** Its `scale` is that of the map */
	world: InfectionWorld;
	seconds: number;
	isRiding: boolean;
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
	/** Before the others move, only while there are people */
	act?(step: InfectionStep): void;
	/** After everybody has moved */
	update?(step: InfectionStep): void;
	/** With the people of this frame */
	draw?(scale: number): void;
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
	['咬對手', RivalBite],
	['咬', Bite],
	['舌頭', Tongue],
	['撞門', DoorBash],
	['破窗', WindowBreak],
	// takes whatever is left
	['揮空', Swing],
	['脫困', Unstuck],
	['獵人眼', HunterEyeView]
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
