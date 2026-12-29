import React, {useState} from "react";
import '../../../../../partmoor/report.js';
import styles from './ShotReport.scss';
import lossRecord from "~/app/lossRecord";
import {askShot} from "~/app/screenshot";
import {cleanReport} from "~/lib/report/reportFields";

/** How long the answer stays */
const Shown = 5000;

/** One press while playing sends what is on the screen and the record (#826). Nothing to type, nothing to confirm */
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

	return (
		<button data-stat='shot-report'
			type='button'
			className={styles.shot}
			disabled={busy}
			title='按一下就送出目前的遊戲畫面截圖和紀錄（不含名字、存檔、位置）'
			aria-label='截圖回報：送出目前的遊戲畫面和紀錄'
			// a press here is not a look around or a shot
			onPointerDown={(e): void => e.stopPropagation()}
			onClick={(e): void => {
				e.currentTarget.blur();
				press();
			}}
		>
			{said || '截圖回報'}
		</button>
	);
};

export default React.memo(ShotReport);
