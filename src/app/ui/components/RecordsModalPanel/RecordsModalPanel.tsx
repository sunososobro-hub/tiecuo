import React, {useEffect, useState} from "react";
import ModalPanel from "~/app/ui/components/ModalPanel";
import ModalCategory from "~/app/ui/components/ModalPanel/ModalCategory";
import ModalCategoryContainer from "~/app/ui/components/ModalPanel/ModalCategoryContainer";
import {getRecords} from "~/app/records";
import {countKills, describeAccuracy, getWeaponLabel, RecordWeapons} from "~/lib/game/records";
import {OnlyGun} from "~/lib/game/onlyGun";
import styles from './RecordsModalPanel.scss';

/** The game goes on behind the page */
const RefreshEvery = 1000;

const Row: React.FC<{label: string; value: string}> = ({label, value}) => (
	<div className={styles.row}><dt>{label}</dt><dd>{value}</dd></div>
);

const times = (count: number, unit: string): string => `${count.toLocaleString('en-US')} ${unit}`;

/** What the player has done in the zombie game, over all games (#545) */
const RecordsModalPanel: React.FC<{onClose: () => void}> = ({onClose}) => {
	const [records, setRecords] = useState(getRecords);

	useEffect(() => {
		const timer = setInterval(() => setRecords(getRecords()), RefreshEvery);

		return () => clearInterval(timer);
	}, []);

	if (OnlyGun) {
		return <ModalPanel title={'戰績'} onClose={onClose}>
			<ModalCategoryContainer>
				<ModalCategory label={'打殭屍'}>
					<dl className={styles.list}>
						<Row label={`${getWeaponLabel(OnlyGun)}擊殺`} value={times(records.kills[OnlyGun] ?? 0, '隻')}/>
						<Row label={'爆頭'} value={times(records.heads, '次')}/>
						<Row label={'被咬'} value={times(records.bites, '次')}/>
					</dl>
				</ModalCategory>
			</ModalCategoryContainer>
		</ModalPanel>;
	}

	return <ModalPanel title={'戰績'} onClose={onClose}>
		<ModalCategoryContainer>
			<ModalCategory label={`擊殺　共 ${times(countKills(records), '隻')}`}>
				<dl className={`${styles.list} ${styles['list--two']}`}>
					{RecordWeapons.map(weapon => (
						<Row key={weapon} label={getWeaponLabel(weapon)} value={times(records.kills[weapon] ?? 0, '隻')}/>
					))}
				</dl>
			</ModalCategory>
			<ModalCategory label={'射擊'}>
				<dl className={styles.list}>
					<Row label={'開槍'} value={times(records.shots, '發')}/>
					<Row label={'命中'} value={times(records.shotHits, '發')}/>
					<Row label={'命中率'} value={describeAccuracy(records)}/>
				</dl>
			</ModalCategory>
			<ModalCategory label={'交手'}>
				<dl className={styles.list}>
					<Row label={'打中殭屍'} value={times(records.hits, '下')}/>
					<Row label={'被咬'} value={times(records.bites, '次')}/>
				</dl>
			</ModalCategory>
		</ModalCategoryContainer>
	</ModalPanel>;
};

export default React.memo(RecordsModalPanel);
