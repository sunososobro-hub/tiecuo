// The one list of which key does what (#1239), shown by the pause menu and nowhere else in a panel.
// A key that is added or changed in the game is changed here too.
import {Moves} from "~/app/world/infection/InfectKeys";
import type {GameMode} from "~/lib/game/mode";
import {canCall} from "~/lib/game/ownRide";
import {isDebugMode} from "~/app/debug";

type Key = [cap: string, what: string];

const Walk: Key[] = [['WASD', '走'], ['Shift', '跑']];
const Look: Key[] = [['C', '蹲'], ['V', '換視角'], ['.', '小地圖'], [',', '大地圖'], ['M', '靜音']];
const Back: Key = ['Esc', '回遊戲'];

/** Only with ?fly and ?debug: the live site is walked */
const Fly: Key[] = [
	['WASD', '飛'], ['空白 / E', '上升'], ['Q / C', '下降'], ['滾輪', '調速度'], ['Shift', '加速'], ['F / Tab', '飛行、地圖'],
	['Ctrl+U', '藏起按鈕']
];

export function getKeys(mode: GameMode, isWalking: boolean, canFly: boolean): Key[] {
	if (!isWalking) {
		return canFly ? [...Fly, Back] : [];
	}

	if (mode === 'infect') {
		// the moves are those of the strip on the screen; the mouse has its own place
		return [...Walk, ...Moves.filter(([, key]) => key !== '左鍵').map(([name, key]): Key => [key, name]), Back];
	}

	const fight: Key[] = mode === 'zombie' ? [['K', '推'], ['R', '換彈']] : [];

	// only on the island of the temples there is anywhere to go
	const go: Key[] = mode === 'relax' ? [['G', '雲蓮島傳送']] : [];
	// while it is going on and after it was given up (#1442)
	const run: Key[] = mode === 'race' ? [['R', '重來'], ['G', '換路線']] : mode === 'freeway' ? [['A D', '換車道'], ['K', '閃大燈'], ['R', '結束後再開']] : [];
	const ride: Key[] = canCall(mode, isDebugMode) ? [['B', '叫車']] : [];

	return [...Walk, ['E', '開門、上下車'], ...ride, ...fight, ...go, ...run, ...Look, Back];
}
