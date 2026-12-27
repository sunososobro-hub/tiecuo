import React, {useState} from "react";
import {getVolumes, setVolume} from "~/street/sounds.js";
import Setting from "./Setting";
import styles from "./Setting.scss";

// The player's volume knobs (#500); what each turns is in street/sounds.js
const Knobs: [string, string][] = [['all', '總音量'], ['breath', '呼吸聲'], ['zombie', '殭屍聲']];

export const resetVolumes = (): void => Knobs.forEach(([key]) => setVolume(key, 1));

const SoundVolumes: React.FC = () => {
	const [values, setValues] = useState<Record<string, number>>(getVolumes);

	return <>
		{Knobs.map(([key, name]) => <Setting key={key} name={name}>
			<div className={styles.range}>
				<div className={styles.range__value}>{Math.round(values[key] * 100)}%</div>
				<input
					className={styles.range__input}
					type={'range'}
					min={0}
					max={100}
					step={5}
					value={Math.round(values[key] * 100)}
					aria-label={name}
					onChange={(e): void => {
						setVolume(key, Number(e.target.value) / 100);
						setValues(getVolumes());
					}}
				/>
			</div>
		</Setting>)}
	</>;
}

export default React.memo(SoundVolumes);
