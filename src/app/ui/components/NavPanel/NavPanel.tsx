import React, {useContext, useEffect, useState} from "react";
import styles from './NavPanel.scss';
import {IoSettingsOutline, IoTrophyOutline} from 'react-icons/io5';
import {ActionsContext} from "~/app/ui/UI";
import devTools from "~/app/ui/devTools";
import Menu from "~/app/menu/menuState";
import {hasDead} from "~/lib/game/mode";

const geolocationOptions = {
	enableHighAccuracy: true,
	timeout: 30000,
	maximumAge: 300_000
};

/** One round button at the upper right; settings, about and "where am I" are inside it (#180) */
const NavPanel: React.FC<{
	setActiveModalWindow: (name: string) => void;
	activeModalWindow: string;
}> = (
	{
		setActiveModalWindow,
		activeModalWindow
	}
) => {
	const actions = useContext(ActionsContext);
	const [isOpen, setIsOpen] = useState(false);
	const [isLocating, setLocating] = useState(false);
	const [hasRecords, setHasRecords] = useState(hasDead(Menu.mode));

	// what is played is chosen on the home page, after this has been drawn
	useEffect(() => Menu.listen(() => setHasRecords(hasDead(Menu.mode))), []);

	const open = (name: string): void => {
		setActiveModalWindow(name);
		setIsOpen(false);
	};

	const locate = (): void => {
		setLocating(true);
		navigator.geolocation.getCurrentPosition(position => {
			actions.goToLatLon(position.coords.latitude, position.coords.longitude);
			setLocating(false);
			setIsOpen(false);
		}, error => {
			console.error(error);
			setLocating(false);
		}, geolocationOptions);
	};

	return (
		<div className={styles.nav}>
			{hasRecords && <button
				className={styles.nav__icon}
				aria-label='戰績'
				aria-expanded={activeModalWindow === 'records'}
				onClick={(): void => open(activeModalWindow === 'records' ? '' : 'records')}
			>
				<IoTrophyOutline size={24}/>
			</button>}
			<button
				className={styles.nav__icon}
				aria-label='選單'
				aria-expanded={isOpen}
				onClick={(): void => {
					// with a window open the button closes it, as it did before
					if (activeModalWindow) {
						open('');
					} else {
						setIsOpen(!isOpen);
					}
				}}
			>
				<IoSettingsOutline size={24}/>
			</button>
			{
				isOpen && <div className={styles.nav__menu}>
					{navigator.geolocation && <button disabled={isLocating} onClick={locate}>
						{isLocating ? '定位中…' : '到我的位置'}
					</button>}
					{devTools && <button onClick={(): void => open('savedPlaces')}>收藏地點</button>}
					<button onClick={(): void => open('settings')}>設定</button>
					<button onClick={(): void => open('info')}>關於</button>
				</div>
			}
		</div>
	);
}

export default React.memo(NavPanel);
