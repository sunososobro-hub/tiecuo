// Beside the big map of a game that leads somewhere (`lib/game/mapGuide.ts`): where to and how far, what the signs mean, and the place tapped
import React, {useEffect, useState} from "react";
import {Facility, FacilityKinds, getGuide} from "~/lib/game/mapGuide";
import {SignName, Signs} from "./guideMarks";
import styles from './BigMap.scss';

const LookEvery = 300;

const Badge: React.FC<{name: SignName}> = ({name}) => <svg viewBox='0 0 24 24' aria-hidden='true' style={{background: Signs[name].color}}>
	<path d={Signs[name].shape} fill='#fff' fillRule='evenodd' transform='translate(4.4 4.4) scale(.633)'/>
</svg>;

const GuidePanel: React.FC<{chosen: Facility | null; onChoose: (facility: Facility | null) => void}> = ({chosen, onChoose}) => {
	const [, setLooks] = useState(0);

	useEffect(() => {
		const timer = window.setInterval(() => setLooks(looks => looks + 1), LookEvery);

		return () => window.clearInterval(timer);
	}, []);

	const guide = getGuide();

	if (!guide) {
		return null;
	}

	const {words, picked} = guide;
	const isLed = picked !== null && (chosen === null || chosen.id === picked.id);
	const shown = chosen ?? picked;

	return <div className={styles.guide} data-map-guide=''>
		{guide.target && <p className={styles.goal}><b>{guide.goal}</b><span>{guide.distance}</span></p>}
		{shown && <div className={styles.chosen}>
			<Badge name={shown.kind}/>
			<b>{words.kinds[shown.kind]}</b>
			{guide.noteOf(shown) && <em>{guide.noteOf(shown)}</em>}
			<button data-stat='map-lead' onClick={(): void => {
				guide.pick(isLed ? null : shown);
				onChoose(null);
			}}>{isLed ? words.stop : words.lead}</button>
		</div>}
		<ul className={styles.legend}>
			{FacilityKinds.map(kind => <li key={kind}><Badge name={kind}/>{words.kinds[kind]}</li>)}
			<li><Badge name='home'/>{words.home}</li>
			<li><Badge name='car'/>{words.car}</li>
			<li><Badge name='target'/>{words.target}</li>
		</ul>
		{words.note && <p className={styles.noSignal}>{words.note}</p>}
	</div>;
};

export default GuidePanel;
