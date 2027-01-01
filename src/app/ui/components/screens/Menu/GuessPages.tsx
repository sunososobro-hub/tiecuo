import React, {useEffect, useState} from "react";
import classes from './Menu.scss';
import {BoardList} from "./ZombieBoard";
import {createGameBoard} from "~/app/world/infection/InfectBoard";
import loadGuess from "~/app/world/guess/loadGuess";
import {describeGuessScore, GuessBoardGame, GuessRules} from "../../../../../lib/game/guess";

/** 殭屍 or 猜地點 (#1100), over the home page */
export const ModeChoice: React.FC<{onZombie: () => void; onGuess: () => void}> = ({onZombie, onGuess}) => (
	<div className={classes.confirm} role={'dialog'} aria-modal={true}>
		<div>
			<p>要玩哪一個？</p>
			<button autoFocus data-stat='entry-zombie' className={classes.pick} onClick={onZombie}>殭屍</button>
			<button data-stat='entry-guess' onClick={onGuess}>猜地點（開發中）</button>
		</div>
	</div>
);

/** The start page of 「猜地點」, with the list of its own */
export const GuessStart: React.FC<{onStart: () => void; onBack: () => void}> = ({onStart, onBack}) => {
	const [board, setBoard] = useState(false);

	useEffect(() => {
		loadGuess().catch(e => console.warn('Asked for again when it starts', e));
	}, []);

	if (board) {
		return <BoardList
			title={'猜地點排行榜'} note={`比一局 ${GuessRules.rounds} 題的總命中率`}
			create={(): ReturnType<typeof createGameBoard> => createGameBoard(GuessBoardGame)} describe={describeGuessScore} onClose={(): void => setBoard(false)}
		/>;
	}

	return <div className={classes.confirm} role={'dialog'} aria-modal={true}>
		<div>
			<p>猜地點（開發中）<br/>共 {GuessRules.rounds} 題，每題看 {GuessRules.canWalk ? GuessRules.walkSeconds : GuessRules.lookSeconds} 秒，<br/>
				再到台灣地圖上點出剛才在哪。</p>
			<button data-stat='guess-start' className={classes.pick} onClick={onStart}>開始</button>
			<button data-stat='guess-board' onClick={(): void => setBoard(true)}>排行榜</button>
			<button data-stat='guess-back' onClick={onBack}>返回</button>
		</div>
	</div>;
};
