import React, {useEffect, useState} from "react";
import {MdFullscreen} from "react-icons/md";
import Menu from "~/app/menu/menuState";
import sideways from "~/app/sideways";
import styles from './FullscreenButton.scss';

const Changes = ['fullscreenchange', 'webkitfullscreenchange'];

/** A small way into the full screen, there only while a phone shows its address bar (#799) */
const FullscreenButton: React.FC = () => {
	const [isMissing, setMissing] = useState(() => sideways.fullscreenMissing);
	const [isHome, setHome] = useState(Menu.open);

	useEffect(() => {
		const read = (): void => setMissing(sideways.fullscreenMissing);
		Changes.forEach(name => document.addEventListener(name, read));

		return () => Changes.forEach(name => document.removeEventListener(name, read));
	}, []);

	useEffect(() => Menu.listen(() => setHome(Menu.open)), []);

	return isMissing && <button data-stat='fullscreen'
		className={isHome ? `${styles.full} ${styles.home}` : styles.full}
		aria-label={'全螢幕'}
		onClick={(): void => {
			sideways.enter();
		}}
	>
		<MdFullscreen size={24}/>
	</button>;
};

export default React.memo(FullscreenButton);
