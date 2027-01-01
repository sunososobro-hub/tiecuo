import React, {useEffect, useState} from "react";
import styles from './NavPanel.scss';
import {canFullscreen, enterFullscreen, isFullscreen} from "~/lib/game/sideways";
import sideways from "~/app/sideways";

const Changes = ['fullscreenchange', 'webkitfullscreenchange'];

/** The full screen on and off (#574). Left by this button it stays left, left some other way the next tap goes back (#799) */
const FullscreenItem: React.FC<{onDone: () => void}> = ({onDone}) => {
	const [isFull, setFull] = useState(() => isFullscreen(document));

	useEffect(() => {
		const read = (): void => setFull(isFullscreen(document));
		Changes.forEach(name => document.addEventListener(name, read));

		return () => Changes.forEach(name => document.removeEventListener(name, read));
	}, []);

	if (!canFullscreen(document)) {
		// computers have the button too, and the part answers for phones only
		const isInstalled = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

		return isInstalled ? null : <p className={styles.nav__note}>這個瀏覽器不能全螢幕。<br/>把網頁「加入主畫面」，從那裡開就是。</p>;
	}

	return <button data-stat='nav-fullscreen' aria-pressed={isFull} style={{width: '100%'}} onClick={(): void => {
		if (isFull) {
			sideways.leave();
		} else if (sideways.phone) {
			sideways.enter();
		} else {
			enterFullscreen(document);
		}

		onDone();
	}}>{isFull ? '離開全螢幕' : '全螢幕'}</button>;
};

export default FullscreenItem;
