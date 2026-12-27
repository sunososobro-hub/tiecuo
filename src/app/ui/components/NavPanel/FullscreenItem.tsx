import React, {useEffect, useState} from "react";
import styles from './NavPanel.scss';
import {canFullscreen, enterFullscreen, isFullscreen, leaveFullscreen} from "~/lib/game/sideways";
import sideways from "~/app/sideways/sideways";

const Changes = ['fullscreenchange', 'webkitfullscreenchange'];

/** Opened from the phone's home screen it has no address bar to begin with */
const isInstalled = (): boolean => window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

/** The full screen on and off (#574). Leaving it some other way is left at that */
const FullscreenItem: React.FC<{onDone: () => void}> = ({onDone}) => {
	const [isFull, setFull] = useState(() => isFullscreen(document));

	useEffect(() => {
		const read = (): void => setFull(isFullscreen(document));
		Changes.forEach(name => document.addEventListener(name, read));

		return () => Changes.forEach(name => document.removeEventListener(name, read));
	}, []);

	if (!canFullscreen(document)) {
		return isInstalled() ? null : <p className={styles.nav__note}>這個瀏覽器不能全螢幕。<br/>把網頁「加入主畫面」，從那裡開就是。</p>;
	}

	return <button aria-pressed={isFull} onClick={(): void => {
		if (isFull) {
			leaveFullscreen(document);
		} else if (sideways.isPhone) {
			sideways.start();
		} else {
			enterFullscreen(document);
		}

		onDone();
	}}>{isFull ? '離開全螢幕' : '全螢幕'}</button>;
};

export default FullscreenItem;
