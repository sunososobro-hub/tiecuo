import React, {useEffect, useState} from "react";
import styles from './NavPanel.scss';
import {IoSettingsOutline, IoTrophyOutline} from 'react-icons/io5';
import GoToPlace from "./GoToPlace";
import FullscreenItem from "./FullscreenItem";
import devTools from "~/app/ui/devTools";
import Menu from "~/app/menu/menuState";
import {hasDead} from "~/lib/game/mode";

/** One round button at the upper right; settings, about and a place to go to are inside it (#180, #542) */
const NavPanel: React.FC<{
	setActiveModalWindow: (name: string) => void;
	activeModalWindow: string;
}> = (
	{
		setActiveModalWindow,
		activeModalWindow
	}
) => {
	const [isOpen, setIsOpen] = useState(false);
	const [hasRecords, setHasRecords] = useState(hasDead(Menu.mode));

	// what is played is chosen on the home page, after this has been drawn
	useEffect(() => Menu.listen(() => setHasRecords(hasDead(Menu.mode))), []);

	const open = (name: string): void => {
		setActiveModalWindow(name);
		setIsOpen(false);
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
					<GoToPlace onArrive={(): void => setIsOpen(false)}/>
					{devTools && <button onClick={(): void => open('savedPlaces')}>收藏地點</button>}
					<FullscreenItem onDone={(): void => setIsOpen(false)}/>
					<button onClick={(): void => open('settings')}>設定</button>
					<button onClick={(): void => open('info')}>關於</button>
				</div>
			}
		</div>
	);
}

export default React.memo(NavPanel);
