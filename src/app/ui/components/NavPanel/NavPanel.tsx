import React, {useCallback, useEffect, useState} from "react";
import styles from './NavPanel.scss';
import {IoMoonOutline, IoSettingsOutline, IoSkullOutline, IoSunnyOutline} from 'react-icons/io5';
import gameHud from "~/app/gameHud";
import GameMenu, {createGamePause} from "./GameMenu";
import Menu from "~/app/menu/menuState";
import {hasDead} from "~/lib/game/mode";
import {countTally} from "~/lib/game/records";
import {isStoryMode} from "~/app/storyMode";

const HudEvery = 250;

const readHud = (): {kills: number; clock: string; isNight: boolean} => (
	{kills: countTally(gameHud.tally), clock: gameHud.clock, isNight: gameHud.isNight}
);

/** One round button at the upper right; the menu over the game is behind it (#180, #542, partmoor#141) */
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
	const [hud, setHud] = useState(readHud);
	const [hasRecords, setHasRecords] = useState(hasDead(Menu.mode));
	const [isPaused, setPaused] = useState(false);
	const [pause] = useState(createGamePause);
	const closeMenu = useCallback((): void => setIsOpen(false), []);

	// what is played is chosen on the home page, after this has been drawn
	useEffect(() => Menu.listen(() => setHasRecords(hasDead(Menu.mode))), []);

	useEffect(() => {
		const timer = setInterval(() => setHud(old => {
			const now = readHud();

			return now.kills === old.kills && now.clock === old.clock && now.isNight === old.isNight ? old : now;
		}), HudEvery);

		return () => clearInterval(timer);
	}, []);

	const open = (name: string): void => {
		setActiveModalWindow(name);
		setIsOpen(false);
	};

	return (
		<div className={styles.nav}>
			{isPaused && <button data-stat='nav-unpause' className={styles.paused} onClick={(): void => {
				pause.remove('street');
				setPaused(false);
			}}>暫停中，點一下繼續</button>}
			{hasRecords && <div className={styles.hud}>
				{/* before anybody has fallen the skull would give the story away (#1148) */}
				{(!isStoryMode || hud.kills > 0) && <button data-stat='nav-records'
					className={styles.hud__kills}
					aria-label='戰績'
					aria-expanded={activeModalWindow === 'records'}
					onClick={(): void => open(activeModalWindow === 'records' ? '' : 'records')}
				>
					<IoSkullOutline size={20}/>
					{/* a new one each time, so that the number jumps */}
					<span key={hud.kills} className={hud.kills > 0 ? styles.hud__count : ''}>{hud.kills}</span>
				</button>}
				{hud.clock && <div className={styles.hud__clock}>
					{hud.isNight ? <IoMoonOutline size={14}/> : <IoSunnyOutline size={14}/>}
					<span>{hud.clock}</span>
				</div>}
			</div>}
			<button data-stat='nav-menu'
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
			<GameMenu
				pause={pause}
				isOpen={isOpen}
				onClose={closeMenu}
				onWindow={open}
				onStreetView={setPaused}
			/>
		</div>
	);
}

export default React.memo(NavPanel);
