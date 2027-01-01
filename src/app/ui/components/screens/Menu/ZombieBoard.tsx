import React, {useEffect, useState} from "react";
import classes from './ZombieBoard.scss';
import {createZombieBoard, describeScore} from "~/app/world/infection/InfectBoard";

interface Line {name: string; score: number}

interface ListProps {
	title: string;
	/** What is compared, in a line */
	note: string;
	create: () => {top(): Promise<{top: Line[]} | null>};
	describe: (score: number) => string;
	onClose: () => void;
}

/** One list over the home page. The names are typed by strangers: React puts them in as text */
export const BoardList: React.FC<ListProps> = ({title, note, create, describe, onClose}) => {
	// undefined while being read, null when it cannot be
	const [top, setTop] = useState<Line[]>(undefined);

	useEffect(() => {
		let gone = false;
		create().top().then(answer => !gone && setTop(answer?.top ?? null));

		return () => {
			gone = true;
		};
	}, []);

	// opened from the entry of the home page, over it (#804)
	return <div className={classes.over} role={'dialog'} aria-modal={true} onClick={onClose}>
		<section className={classes.board} aria-label={title} onClick={(e): void => e.stopPropagation()}>
			<h3>{title}</h3>
			<p>{note}</p>
		{top === undefined ? <p>讀取中…</p> : top === null ? <p>讀不到排行榜</p> : top.length === 0 ? <p>還沒有人上榜</p> :
			<ol>{top.map((line, i) => <li key={i}>
				<span>{i + 1}. {line.name || '匿名'}</span>
				<small>{describe(line.score)}</small>
			</li>)}</ol>}
			<button data-stat='board-close' onClick={onClose}>關閉</button>
		</section>
	</div>;
};

/** 「感染排行榜」 (#801) */
const ZombieBoard: React.FC<{onClose: () => void}> = ({onClose}) => <BoardList
	title={'感染排行榜'} note={'比「你感染 N 人」：親口咬到的才算'}
	create={createZombieBoard} describe={(score): string => describeScore(score, '')} onClose={onClose}
/>;

export default ZombieBoard;
