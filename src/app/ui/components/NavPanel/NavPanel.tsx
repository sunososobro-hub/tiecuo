import React, {useEffect, useState} from "react";
import styles from './NavPanel.scss';
import {IoSettingsOutline, IoTrophyOutline} from 'react-icons/io5';
import GoToPlace from "./GoToPlace";
import FullscreenItem from "./FullscreenItem";
import FrameMeter from "~/app/FrameMeter";
import devTools from "~/app/ui/devTools";
import Menu from "~/app/menu/menuState";
import {hasDead} from "~/lib/game/mode";
import {getRecords} from "~/app/records";
import {countKills} from "~/lib/game/records";

const KillsEvery = 500;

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
	const [kills, setKills] = useState(() => countKills(getRecords()));
	const [hasRecords, setHasRecords] = useState(hasDead(Menu.mode));

	// what is played is chosen on the home page, after this has been drawn
	useEffect(() => Menu.listen(() => setHasRecords(hasDead(Menu.mode))), []);

	// a phone shows the number itself (#573)
	useEffect(() => {
		const timer = setInterval(() => setKills(countKills(getRecords())), KillsEvery);

		return () => clearInterval(timer);
	}, []);

	const open = (name: string): void => {
		setActiveModalWindow(name);
		setIsOpen(false);
	};

	return (
		<div className={styles.nav}>
			{hasRecords && <button
				className={`${styles.nav__icon} ${styles.nav__records}`}
				aria-label='戰績'
				aria-expanded={activeModalWindow === 'records'}
				onClick={(): void => open(activeModalWindow === 'records' ? '' : 'records')}
			>
				<IoTrophyOutline size={24}/>
				<span className={styles.nav__kills}>擊殺 {kills}</span>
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
					<button aria-pressed={FrameMeter.isShown} onClick={(): void => {
						FrameMeter.toggle();
						setIsOpen(false);
					}}>{FrameMeter.isShown ? '不顯示幀率' : '顯示幀率'}</button>
					<button onClick={(): void => {
						FrameMeter.copy();
						setIsOpen(false);
					}}>複製效能紀錄</button>
					<button onClick={(): void => open('info')}>關於</button>
				</div>
			}
		</div>
	);
}

export default React.memo(NavPanel);
