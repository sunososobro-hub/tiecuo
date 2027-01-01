import React, {useEffect, useState} from "react";
import sideways from "~/app/sideways";
import Setting from "./Setting";
import styles from "./Setting.scss";

/** Only where the picture is turned inside an upright page (#607): the phone may lie on its other side */
const TurnSetting: React.FC = () => {
	const [isShown, setShown] = useState(() => sideways.turned !== null);

	useEffect(() => sideways.onTurn(() => setShown(sideways.turned !== null)), []);

	return isShown && <Setting name={'畫面上下顛倒'}>
		<div className={styles.selectButtons}>
			<button data-stat='setting-turn' className={styles.selectButtons__button} onClick={(): void => sideways.turnRound()}>轉過來</button>
		</div>
	</Setting>;
};

export default React.memo(TurnSetting);
