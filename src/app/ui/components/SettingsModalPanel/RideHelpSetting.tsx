import React, {useState} from "react";
import {getRideHelpLevel, setRideHelpChoice} from "~/app/rideHelpChoice";
import {HelpLevel, HelpLevels, HelpNames} from "~/lib/game/rideHelp";
import Setting from "./Setting";
import styles from "./Setting.scss";

const Says: Record<HelpLevel, string> = {
	easy: '入彎前自動減速，放開方向鍵會跟著路走',
	standard: '彎前有箭頭和建議時速，車子全由你控制',
	hard: '什麼都不幫，也不提示'
};

/** How much help the motorcycle gets in the bends (#1408) */
const RideHelpSetting: React.FC = () => {
	const [level, setLevel] = useState<HelpLevel>(getRideHelpLevel);

	return <>
		<Setting name={'重機過彎輔助'}>
			<div className={styles.selectButtons}>
				{HelpLevels.map(value => <button data-stat='setting-ride-help'
					className={styles.selectButtons__button + (level === value ? ' ' + styles['selectButtons__button--disabled'] : '')}
					key={value}
					aria-pressed={level === value}
					onClick={(): void => {
						setRideHelpChoice(value);
						setLevel(value);
					}}
				>{HelpNames[value]}</button>)}
			</div>
		</Setting>
		<p style={{margin: 0, fontSize: 12, lineHeight: 1.8}}>{Says[level]}</p>
	</>;
};

export default React.memo(RideHelpSetting);
