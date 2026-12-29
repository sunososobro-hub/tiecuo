import React, {useEffect, useState} from "react";
import '../../../../../partmoor/report.js';
import {ShotEvent} from "../NavPanel/HudTools";
import styles from './ShotReport.scss';
import lossRecord from "~/app/lossRecord";
import {askShot} from "~/app/screenshot";
import {cleanReport} from "~/lib/report/reportFields";

/** How long the answer stays */
const Shown = 5000;

/** One press in the gear's menu sends what is on the screen and the record (#826, #903). Nothing to type, nothing to confirm */
const ShotReport: React.FC = () => {
	const [said, setSaid] = useState('');
	const [busy, setBusy] = useState(false);

	const press = async (): Promise<void> => {
		setBusy(true);
		setSaid('送出中…');

		const picture = await askShot();
		const kept = cleanReport(lossRecord.facts(), '');
		const answer = picture && kept ? await Partmoor.createReport({perDay: 10}).send(kept.data, '', picture) : {error: 'off'};

		setSaid('code' in answer ? `已送出，編號 ${answer.code}` : answer.error === 'off' ? '現在送不出去' : '送太多次了');
		setTimeout(() => {
			setSaid('');
			setBusy(false);
		}, Shown);
	};

	// asked for from the gear's menu (#903); one at a time
	useEffect(() => {
		const ask = (): void => {
			if (!busy) {
				press();
			}
		};
		window.addEventListener(ShotEvent, ask);

		return () => window.removeEventListener(ShotEvent, ask);
	}, [busy]);

	return said ? <div className={styles.shot} role='status'>{said}</div> : null;
};

export default React.memo(ShotReport);
