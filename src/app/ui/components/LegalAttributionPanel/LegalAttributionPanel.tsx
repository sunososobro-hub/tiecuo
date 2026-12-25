import React from "react";
import Panel from "~/app/ui/components/Panel";
import styles from './LegalAttributionPanel.scss';

const LegalAttribution: React.FC = () => {
	return <Panel className={styles.attributionPanel}>
		© <a href={'https://www.openstreetmap.org/copyright'} target={'_blank'}>OpenStreetMap</a>
		{' '}
		© <a href={'https://docs.overturemaps.org/attribution/'} target={'_blank'}>Overture Maps</a>
		{' '}
		© <a href={'https://doi.org/10.5281/zenodo.8174931'} target={'_blank'}>Shi et al. (CC BY 4.0)</a>
		{' '}
		© <a href={'https://data.gov.tw/dataset/178729'} target={'_blank'}>內政部 2026 年版 DTM</a>
		{' '}
		<a href={'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'} target={'_blank'}>Terrain Tiles</a>
		{' '}
		<a href={'/licenses.html'} target={'_blank'}>授權聲明</a>
	</Panel>
}

export default React.memo(LegalAttribution);