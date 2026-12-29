import React, {useState} from "react";
import {DefaultRadioChoice} from "~/lib/game/radio";
import {getRadioChoice, setRadioChoice} from "~/app/radio/radioChoice";
import Setting from "./Setting";
import styles from "./Setting.scss";
import radioStyles from "./RadioSetting.scss";

export const resetRadioVolume = (): void => setRadioChoice({knob: DefaultRadioChoice.knob});

/** The car radio (#565): on or off, how loud, and what whoever records the game has to know */
const RadioSetting: React.FC = () => {
	const [choice, setChoice] = useState(getRadioChoice);
	const change = (part: Partial<typeof choice>): void => {
		setRadioChoice(part);
		setChoice(getRadioChoice());
	};
	const percent = Math.round(choice.knob * 100);

	return <>
		<Setting name={'車上電台'}>
			<div className={styles.selectButtons}>
				{[true, false].map(isOn => <button data-stat='setting-radio'
					className={styles.selectButtons__button +
						(choice.isOn === isOn ? ' ' + styles['selectButtons__button--disabled'] : '')}
					key={String(isOn)}
					aria-pressed={choice.isOn === isOn}
					onClick={(): void => change({isOn})}
				>{isOn ? '開' : '關'}</button>)}
			</div>
			<div className={styles.range}>
				<div className={styles.range__value}>{percent}%</div>
				<input
					className={styles.range__input}
					type={'range'}
					min={0}
					max={100}
					step={5}
					value={percent}
					aria-label={'車上電台音量'}
					onChange={(e): void => change({knob: Number(e.target.value) / 100})}
				/>
			</div>
		</Setting>
		<div className={radioStyles.note}>歌曲有登記 Content ID，錄影或直播上傳可能會被認領，不想要就先關電台。</div>
	</>;
}

export default React.memo(RadioSetting);
