// What the cover says while one waits to be in the game (#874): the step, and what there is to do once inside.

import {GameMode} from "../../lib/game/mode";

/** The button is 「咬」 on a phone, the left button of the mouse on a computer */
const Tips: Partial<Record<GameMode, string>> = {
	infect: '你是殭屍：靠近活人按「咬」（電腦按左鍵）'
};

export function getEnterLine(step: string, mode: GameMode): string {
	const tip = Tips[mode];

	return tip ? `${step}　${tip}` : step;
}
