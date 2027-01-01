// What the running game shows at the upper left (#534, #546) and tells the sky. Written by PeopleSystem
import {createTally, Tally} from "~/lib/game/records";

const gameHud: {
	/** 「第 1 天 17:40」, null while no game runs */
	clock: string | null;
	/** Minutes of the game's clock for the sky to follow, null: the sky goes its own way */
	minutes: number | null;
	isNight: boolean;
	/** The game stands still until the screen is touched (#577) */
	isPaused: boolean;
	/** Of this game */
	tally: Tally;
	/** Name of the picture level in use, '' in the old engine, which has one */
	picture: string;
} = {clock: null, minutes: null, isNight: false, isPaused: false, tally: createTally(), picture: ''};

export default gameHud;
