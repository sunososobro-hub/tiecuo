import React from "react";
import classes from './Menu.scss';
import {GuessRules} from "../../../../../lib/game/guess";

/** 殭屍 or 猜地點 (#1100), over the home page */
export const ModeChoice: React.FC<{onZombie: () => void; onGuess: () => void}> = ({onZombie, onGuess}) => (
	<div className={classes.confirm} role={'dialog'} aria-modal={true}>
		<div>
			<p>要玩哪一個？</p>
			<button data-stat='entry-zombie' className={classes.pick} onClick={onZombie}>殭屍</button>
			<button data-stat='entry-guess' onClick={onGuess}>猜地點（開發中）</button>
		</div>
	</div>
);

/** The start page of 「猜地點」 */
export const GuessStart: React.FC<{onStart: () => void; onBack: () => void}> = ({onStart, onBack}) => (
	<div className={classes.confirm} role={'dialog'} aria-modal={true}>
		<div>
			<p>猜地點（開發中）<br/>共 {GuessRules.rounds} 題，每題看 {GuessRules.canWalk ? GuessRules.walkSeconds : GuessRules.lookSeconds} 秒，<br/>
				再到台灣地圖上點出剛才在哪。</p>
			<button data-stat='guess-start' className={classes.pick} onClick={onStart}>開始</button>
			<button data-stat='guess-back' onClick={onBack}>返回</button>
		</div>
	</div>
);
