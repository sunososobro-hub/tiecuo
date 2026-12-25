import React from "react";
import Panel from "~/app/ui/components/Panel";
import styles from './LegalAttributionPanel.scss';

const LegalAttribution: React.FC = () => {
	return <Panel className={styles.attributionPanel}>
		© <a href={'https://www.openstreetmap.org/copyright'} target={'_blank'}>OpenStreetMap</a>
		{' '}
		© <a href={'https://data.gov.tw/dataset/178729'} target={'_blank'}>內政部 2026 年版 DTM</a>
		{' '}
		© <span>Powered by Esri</span>
	</Panel>
}

export default React.memo(LegalAttribution);