import React, {useState} from "react";
import {getFireOnly, setFireOnly} from "~/app/phoneChoice";
import Setting from "./Setting";
import styles from "./Setting.scss";

/** Phones only (#573): a mouse has a button of its own for aiming */
const FireSetting: React.FC = () => {
	const [isFireOnly, setChoice] = useState(getFireOnly);

	if (!window.matchMedia('(pointer: coarse)').matches) {
		return null;
	}

	return <Setting name={'按住射'}>
		<div className={styles.selectButtons}>
			{[false, true].map(value => <button data-stat='setting-fire'
				className={styles.selectButtons__button + (isFireOnly === value ? ' ' + styles['selectButtons__button--disabled'] : '')}
				key={String(value)}
				aria-pressed={isFireOnly === value}
				onClick={(): void => {
					setFireOnly(value);
					setChoice(value);
				}}
			>{value ? '只射不瞄' : '瞄準加開火'}</button>)}
		</div>
	</Setting>;
};

export default React.memo(FireSetting);
