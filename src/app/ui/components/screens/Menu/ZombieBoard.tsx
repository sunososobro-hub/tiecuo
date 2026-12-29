import React, {useEffect, useState} from "react";
import classes from './ZombieBoard.scss';
import {createZombieBoard, describeScore} from "~/app/world/infection/InfectBoard";

interface Line {name: string; score: number}

/** 「感染排行榜」 on the home page (#801). The names are typed by strangers: React puts them in as text */
const ZombieBoard: React.FC<{onClose: () => void}> = ({onClose}) => {
	// undefined while being read, null when it cannot be
	const [top, setTop] = useState<Line[]>(undefined);

	useEffect(() => {
		let gone = false;
		createZombieBoard().top().then(answer => !gone && setTop(answer?.top ?? null));

		return () => {
			gone = true;
		};
	}, []);

	// opened from the entry of the home page, over it (#804)
	return <div className={classes.over} role={'dialog'} aria-modal={true} onClick={onClose}>
		<section className={classes.board} aria-label={'感染排行榜'} onClick={(e): void => e.stopPropagation()}>
			<h3>感染排行榜</h3>
			<p>比「你感染 N 人」：親口咬到的才算</p>
		{top === undefined ? <p>讀取中…</p> : top === null ? <p>讀不到排行榜</p> : top.length === 0 ? <p>還沒有人上榜</p> :
			<ol>{top.map((line, i) => <li key={i}>
				<span>{i + 1}. {line.name || '匿名'}</span>
				<small>{describeScore(line.score, '')}</small>
			</li>)}</ol>}
			<button data-stat='board-close' onClick={onClose}>關閉</button>
		</section>
	</div>;
};

export default ZombieBoard;
