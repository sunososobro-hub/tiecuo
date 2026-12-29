// How to play, out of the way (#300): it folds to a small button once the player starts moving or after a while, and
// opens again by hand. Nothing of this game in it.
// 自己寫 hint：這次排程拿不到 partmoor 倉庫，之後搬成 partmoor 零件
import React, {useEffect, useState} from "react";
import styles from './FlightPanel.scss';
import {IoBulbOutline} from 'react-icons/io5';

const FoldAfter = 10000;
const MoveKeys = /^(Key[WASDQ]|Arrow(Up|Down|Left|Right)|Space)$/;

/** Give it a `key` that changes with what it explains, so new words are shown again */
const FoldingHint: React.FC<{text: string}> = ({text}) => {
	const [isOpen, setOpen] = useState(true);
	// opened by hand, it stays until closed by hand
	const [isPinned, setPinned] = useState(false);

	useEffect(() => {
		if (!isOpen || isPinned) {
			return (): void => {};
		}

		const fold = (): void => setOpen(false);
		const onKey = (e: KeyboardEvent): void => {
			if (MoveKeys.test(e.code) && !(e.target instanceof HTMLInputElement)) {
				fold();
			}
		};
		// dragging or clicking the picture, not the buttons on it
		const onPointer = (e: PointerEvent): void => {
			if (e.target instanceof HTMLCanvasElement) {
				fold();
			}
		};
		const timer = window.setTimeout(fold, FoldAfter);
		window.addEventListener('keydown', onKey, true);
		window.addEventListener('pointerdown', onPointer, true);

		return () => {
			window.clearTimeout(timer);
			window.removeEventListener('keydown', onKey, true);
			window.removeEventListener('pointerdown', onPointer, true);
		};
	}, [isOpen, isPinned]);

	return <div className={styles.folding}>
		<button data-stat='help-fold'
			className={styles.foldButton}
			aria-expanded={isOpen}
			onClick={(e): void => {
				// Keep the keys for walking: a focused button would take Space and Enter
				e.currentTarget.blur();
				setPinned(!isOpen);
				setOpen(!isOpen);
			}}
		>操作提示 {isOpen ? '▴' : '▾'}</button>
		{isOpen && <div className={styles.hint}>
			<IoBulbOutline className={styles.deskOnly}/>
			<span><b className={styles.deskOnly}>操作提示：</b>{text}</span>
		</div>}
	</div>;
};

export default FoldingHint;
