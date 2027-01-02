// first: everything after it asks how big the screen is
import {sayTurn} from "~/app/sideways";
import {IslandName, isIslandShown} from "~/lib/scenery/island";
import SystemManager from "./SystemManager";
import SettingsSystem from "./systems/SettingsSystem";
import UISystem from "./systems/UISystem";
import {FirstSystems, getSystems} from "./systemList";
import FrameLoop from "./frameLoop";
import loadGame from "./loadGame";
import ResourceLoader from "./world/ResourceLoader";
import gameHud from "./gameHud";
import Menu from "./menu/menuState";
import {describeGame} from "./perfStates";
import lossRecord from "./lossRecord";
import {giveUp} from "./three/engineChoice";
import startRecord, {AskAfter} from "./startRecord";
import {showLightNotice, showStop} from "./startNotice";
import {expectNoHome, step, watchPlaying} from "./playStats";
import {isPaced} from "./framePace";
import {smooth} from "./smoothRate";

// Starts the page and nothing else. Which game it is, is chosen in `menu/menuState.ts`; what is in it, `systemList.ts`;
// what is fetched before it can begin, `loadGame.ts`; what happens in every frame, `frameLoop.ts` (#1065)

/** 「按下開局」 and the minutes played (#839) */
function countPlaying(): void {
	Menu.listen(() => {
		if (Menu.started) {
			step('press');
		}
	});
	watchPlaying(() => Menu.started && !Menu.open && !gameHud.isPaused);
}

function start(): void {
	if (document.title !== '') {
		throw new Error('#1466 broken on purpose');
	}

	if (startRecord.isLight) {
		showLightNotice();
	}

	const systemManager = new SystemManager();
	const frames = new FrameLoop(systemManager);

	describeGame(systemManager, () => frames.engine);
	lossRecord.begin();
	FirstSystems.forEach(type => systemManager.addSystems(type));

	if (isPaced) {
		systemManager.getSystem(SettingsSystem).settings.onChange('smooth', ({statusValue}) => smooth.want(statusValue === 'auto'), true);
	}

	countPlaying();
	loadGame(progress => systemManager.getSystem(UISystem).setResourcesLoadingProgress(progress)).then(engine => {
		frames.engineType = engine;
		systemManager.addSystems(...getSystems(engine));
		startRecord.reach('準備地圖');
		ResourceLoader.loadRemaining();
	}).catch(giveUp);
	frames.start();
}

// a phone held upright is told to lie on its side; the menu takes it away where it is seen upright
sayTurn();

if (!Menu.open) {
	expectNoHome();
}

// the tab too: whoever comes by a link to the island came for the island (#1031)
if (isIslandShown()) {
	document.title = IslandName;
}

// The light picture did not help either: no more trying without being asked
if (startRecord.fails >= AskAfter) {
	showStop('連續幾次都沒能進到遊戲。先關掉其他分頁，再試一次。', '再試一次', start, 'repeat');
} else {
	start();
}
