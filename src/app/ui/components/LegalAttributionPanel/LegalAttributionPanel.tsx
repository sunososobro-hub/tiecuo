import React, {useContext, useEffect, useState} from "react";
import {useRecoilValue} from "recoil";
import {AtomsContext} from "~/app/ui/UI";
import {isHudHidden} from "~/app/firstVersion";
import Menu from "~/app/menu/menuState";
import Panel from "~/app/ui/components/Panel";
import styles from './LegalAttributionPanel.scss';

/** Whose data the map and its weather are; 關於 shows the same */
export const Credits: React.FC = () => <>
		© <a href={'https://www.openstreetmap.org/copyright'} target={'_blank'}>OpenStreetMap</a>
		{' '}
		© <a href={'https://docs.overturemaps.org/attribution/'} target={'_blank'}>Overture Maps</a>
		{' '}
		© <a href={'https://doi.org/10.5281/zenodo.8174931'} target={'_blank'}>Shi et al. (CC BY 4.0)</a>
		{' '}
		© <a href={'https://data.gov.tw/dataset/178729'} target={'_blank'}>內政部 2026 年版 DTM</a>
		{' '}
		© <a href={'https://esa-worldcover.org/'} target={'_blank'}>ESA WorldCover</a>
		{' '}
		© <a href={'https://data.gov.tw/dataset/57873'} target={'_blank'}>農業部林型圖</a>
		{' '}
		© <a href={'https://data.gov.tw/dataset/128231'} target={'_blank'}>臺北市紅黃線圖</a>
		{' '}
		<a href={'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'} target={'_blank'}>Terrain Tiles</a>
		{' '}
		© <a href={'https://open-meteo.com/'} target={'_blank'}>Open-Meteo</a>
		{' '}
		<a href={'/licenses.html'} target={'_blank'}>授權聲明</a>
</>;

/** OpenStreetMap lets the credit fold away after five seconds; it stays in 關於 */
const CreditSeconds = 6;

const LegalAttribution: React.FC = () => {
	const atoms = useContext(AtomsContext);
	const isLoaded = useRecoilValue(atoms.resourcesLoadingProgress) >= 1;
	const [isGone, setGone] = useState(false);

	// the pages before the game cover the corner: the seconds count only once they are gone (#553)
	const [isCovered, setCovered] = useState(Menu.open);

	useEffect(() => {
		const stop = Menu.listen(() => setCovered(Menu.open));

		return () => {
			stop();
		};
	}, []);

	useEffect(() => {
		if (!isHudHidden || !isLoaded || isCovered) {
			return undefined;
		}

		const timer = window.setTimeout(() => setGone(true), CreditSeconds * 1000);

		return () => window.clearTimeout(timer);
	}, [isLoaded, isCovered]);

	return isGone ? null : <Panel className={styles.attributionPanel}>
		<Credits/>
	</Panel>
}

export default React.memo(LegalAttribution);