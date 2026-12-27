// What the running game shows at the upper left (#534, #546) and tells the sky. Written by PeopleSystem
import {createTally, Tally} from "~/lib/game/records";

const gameHud: {
	/** 「第 1 天 17:40」, null while no game runs */
	clock: string | null;
	/** Minutes of the game's clock for the sky to follow, null: the sky goes its own way */
	minutes: number | null;
	isNight: boolean;
	/** Of this game */
	tally: Tally;
} = {clock: null, minutes: null, isNight: false, tally: createTally()};

export default gameHud;
