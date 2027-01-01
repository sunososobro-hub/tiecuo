import React, {useEffect, useState} from "react";
import classes from './Menu.scss';
import {BoardList} from "./ZombieBoard";
import {createGameBoard} from "~/app/world/infection/InfectBoard";
import loadGuess from "~/app/world/guess/loadGuess";
import {describeGuessScore, GuessBoardGame, GuessRules} from "../../../../../lib/game/guess";

/** The list of 「看點猜點」 (#1100), apart from the zombie one */
export const GuessBoard: React.FC<{onClose: () => void}> = ({onClose}) => <BoardList
	title={'看點猜點排行榜'} note={`比一局 ${GuessRules.rounds} 題的總命中率`}
	create={(): ReturnType<typeof createGameBoard> => createGameBoard(GuessBoardGame)} describe={describeGuessScore} onClose={onClose}
/>;

/** The start page of 「看點猜點」, with the list of its own */
export const GuessStart: React.FC<{onStart: () => void; onBack: () => void}> = ({onStart, onBack}) => {
	const [board, setBoard] = useState(false);

	useEffect(() => {
		loadGuess().catch(e => console.warn('Asked for again when it starts', e));
	}, []);

	if (board) {
		return <GuessBoard onClose={(): void => setBoard(false)}/>;
	}

	return <div className={classes.confirm} role={'dialog'} aria-modal={true}>
		<div>
			<p>看點猜點（開發中）<br/>共 {GuessRules.rounds} 題，每題看 {GuessRules.canWalk ? GuessRules.walkSeconds : GuessRules.lookSeconds} 秒，<br/>
				再到台灣地圖上點出剛才在哪。</p>
			<button data-stat='guess-start' className={classes.pick} onClick={onStart}>開始</button>
			<button data-stat='guess-board' onClick={(): void => setBoard(true)}>排行榜</button>
			<button data-stat='guess-back' onClick={onBack}>返回</button>
		</div>
	</div>;
};
