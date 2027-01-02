// The menu over the game, behind the gear (partmoor#141): drawn, paused and laid out by partmoor's `menu`; what is in
// it, its words, colours and links are told here. What only React can draw (the place to go to, where one is, the full
// screen) is put into boxes of the menu's own.
import React, {useContext, useEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {useRecoilState} from "recoil";
import {ActionsContext, AtomsContext} from "~/app/ui/UI";
import GoToPlace from "./GoToPlace";
import FullscreenItem from "./FullscreenItem";
import HereItem from "./HereItem";
import {getToolItems} from "./HudTools";
import Config from "~/app/Config";
import FrameMeter from "~/app/FrameMeter";
import devTools from "~/app/ui/devTools";
import {searchArea} from "~/app/ui/components/SearchPanel/searchPlaces";
import {nearestPlaces} from "~/lib/game/quickPlaces";
import config from "~/resources/config.json";
import {hasDead} from "~/lib/game/mode";
import type {Viewpoint} from "~/lib/game/streetView";
import Menu from "~/app/menu/menuState";
import session from "~/app/duel/session";
import gameHud from "~/app/gameHud";
import sideways from "~/app/sideways";
import {isStoryMode, storyRestart} from "~/app/storyMode";
import {GameName} from "~/app/title";
import {canFly, isHudHidden} from "~/app/firstVersion";
import {getKeys} from "~/app/ui/keyHelp";

const Repository = 'https://github.com/sunososobro-hub/tin-apocalypse';
/** Empty until GitHub Sponsors is open for the account: then https://github.com/sponsors/sunososobro-hub (partmoor#141) */
const Support = '';

/** What the mouse does in the mode played */
const getMouse = (): ['left' | 'right' | 'move', string][] => [
	...(hasDead(Menu.mode) ? [['left', '攻擊、開槍'], ['right', '瞄準']] as ['left' | 'right', string][] : []),
	...(Menu.mode === 'infect' ? [['left', '撲咬']] as ['left', string][] : []),
	['move', '轉頭看']
];

const isWalking = (): boolean => !sideways.phone && document.body.classList.contains('walking');

export interface GameMenuProps {
	isOpen: boolean;
	onClose: () => void;
	/** A window of the game: 'settings', 'info', 'savedPlaces' */
	onWindow: (name: string) => void;
	/** True while the game stands still for a look at the real street (#577) */
	onStreetView: (isAway: boolean) => void;
}

/** 'menu' while the menu is up, 'street' while one looks at the real street: the game stands still while either holds */
export function createGamePause(): ReturnType<typeof Partmoor.createPause> {
	return Partmoor.createPause({
		// a hidden tab draws nothing by itself
		whenHidden: (): boolean => false,
		onChange: (isPaused): void => {
			gameHud.isPaused = isPaused;
		}
	});
}

const GameMenu: React.FC<GameMenuProps & {pause: ReturnType<typeof Partmoor.createPause>}> = (
	{isOpen, onClose, onWindow, onStreetView, pause}
) => {
	const atoms = useContext(AtomsContext);
	const actions = useContext(ActionsContext);
	const [quality, setQuality] = useRecoilState(atoms.settingsObject('quality'));
	const menu = useRef<PartmoorMenu>(null);
	const [boxes] = useState(() => ({
		goTo: document.createElement('div'), here: document.createElement('div'), full: document.createElement('div')
	}));
	// where one is as the menu opens, and what that place is called (the columns of a wide screen, partmoor#152)
	const view = useRef<Viewpoint | null>(null);
	const area = useRef('');
	/** 「重新開始劇本」 has been tapped: once more to mean it (#1148) */
	const isRestarting = useRef(false);
	// in the survival story nobody is taken elsewhere: that would skip the drive and the petrol (#1148)
	const isStory = (): boolean => isStoryMode && Menu.mode === 'zombie';
	const restart = (): PartmoorMenuItem[] => {
		const ask = (is: boolean): void => {
			isRestarting.current = is;
			menu.current.refresh();
		};

		return isRestarting.current ? [
			{label: '確定重新開始？進度會清掉', keep: true, stat: 'story-restart-yes', onClick: (): void => storyRestart.run?.()},
			{label: '不要，留著', keep: true, stat: 'story-restart-no', onClick: (): void => ask(false)}
		] : [{label: '重新開始劇本', keep: true, stat: 'story-restart', onClick: (): void => ask(true)}];
	};
	const travel = useRef<((lat: number, lon: number) => Promise<void>) | null>(null);
	// what the menu asks for when it is drawn: always of the newest render
	const latest = useRef<PartmoorMenuOptions>(null);

	const tools = (): ReturnType<typeof getToolItems> => getToolItems(() => actions.toggleThirdPerson());

	latest.current = {
		items: ({desk} = {desk: false}): PartmoorMenuItem[] => {
			const {view: look, sound} = tools();

			// with the search box on the screen the place to go to would be there twice (#1084); in the columns it has its own
			return [look, sound, desk && {node: boxes.full}, !desk && isHudHidden && !isStory() && {node: boxes.goTo}];
		},
		more: ({desk} = {desk: false}): PartmoorMenuItem[] => [
			{label: '回主選單', stat: 'nav-home', onClick: (): void => Menu.reopen()},
			...(isStory() ? restart() : []),
			{label: '設定', stat: 'nav-settings', onClick: (): void => onWindow('settings')},
			tools().shot,
			devTools && !isStory() && {label: '收藏地點', onClick: (): void => onWindow('savedPlaces')},
			{label: '關於', stat: 'nav-about', onClick: (): void => onWindow('info')},
			!desk && {node: boxes.full},
			!desk && {node: boxes.here}
		],
		panels: {
			nav: {
				compass: () => view.current && {heading: view.current.heading, text: area.current},
				items: (): PartmoorMenuItem[] => [{node: boxes.here}, !isStory() && {node: boxes.goTo}],
				places: (): PartmoorMenuItem[] => nearestPlaces(isStory() ? [] : config.places, view.current).map(({name, lat, lon}) => ({
					label: name, keep: true, stat: 'goto-quick', onClick: (): void => {
						travel.current?.(lat, lon);
					}
				}))
			},
			help: {mouse: () => isWalking() ? getMouse() : []}
		},
		bottom: (): PartmoorMenuItem[] => [
			{label: FrameMeter.isShown ? '不顯示幀率' : '顯示幀率', stat: 'frame-meter', onClick: (): void => FrameMeter.toggle()},
			{label: '複製效能紀錄', stat: 'copy-perf', onClick: (): void => {
				FrameMeter.copy();
			}}
		],
		quality: {
			label: '畫質',
			stat: 'setting-quality',
			options: Config.SettingsSchema.quality.status.map((value, i) => ({value, label: Config.SettingsSchema.quality.statusLabels[i]})),
			value: (): string => quality.statusValue,
			applied: (): string => gameHud.picture,
			pick: (value): void => setQuality({...quality, statusValue: String(value)})
		},
		keys: (): [string, string][] => sideways.phone ? [] : getKeys(Menu.mode, isWalking(), canFly),
		onClose
	};

	useEffect(() => {
		menu.current = Partmoor.createMenu({
			title: GameName,
			// the colours of styles/window.scss, which the windows wear too (#1239)
			colors: {accent: 'var(--ui-accent)', accentText: 'var(--ui-accent-text)', panel: 'var(--ui-panel)'},
			resumeStat: 'menu-resume',
			moreStat: 'menu-more',
			links: [
				{label: 'GitHub', icon: 'github', href: Repository, stat: 'menu-github'},
				{label: 'Support', icon: 'heart', href: Support, stat: 'menu-support'}
			],
			items: (layout): PartmoorMenuItem[] => latest.current.items(layout),
			more: (layout): PartmoorMenuItem[] => latest.current.more(layout),
			panels: {
				nav: {
					compass: () => latest.current.panels.nav.compass(),
					items: (layout): PartmoorMenuItem[] => latest.current.panels.nav.items(layout),
					places: (layout): PartmoorMenuItem[] => latest.current.panels.nav.places(layout)
				},
				help: {mouse: () => latest.current.panels.help.mouse()}
			},
			bottom: (): PartmoorMenuItem[] => (latest.current.bottom as () => PartmoorMenuItem[])(),
			keys: (): [string, string][] => (latest.current.keys as () => [string, string][])(),
			onClose: (): void => latest.current.onClose()
		});

		return () => menu.current.destroy();
	}, []);

	useEffect(() => {
		isRestarting.current = false;

		if (!isOpen) {
			menu.current.close();
			return;
		}

		// with other players the world goes on without you
		menu.current.update({pause: session.round ? undefined : pause, quality: latest.current.quality});
		view.current = actions.getStreetViewpoint();
		area.current = '';
		menu.current.open();

		// only the columns show it; a partmoor without them never asks
		const desk = menu.current.element?.classList.contains('pm-desk') ?? false;

		if (desk && view.current && Config.NominatimEnabled) {
			const asked = view.current;
			searchArea(asked.lat, asked.lon).then(name => {
				if (view.current === asked) {
					area.current = name;
					menu.current.refresh();
				}
			}).catch(e => console.warn('The area cannot be named', e));
		}
	}, [isOpen]);

	// the chosen quality is shown once it has been taken
	useEffect(() => {
		menu.current.update({quality: latest.current.quality});
	}, [quality]);

	if (!isOpen) {
		return null;
	}

	return <>
		{!isStory() && createPortal(<GoToPlace
			// the map is only fetched and the person only lands while the game runs
			onStart={(): void => pause.remove('menu')}
			onFail={(): void => {
				if (menu.current.isOpen && !session.round) {
					pause.add('menu');
				}
			}}
			onArrive={onClose}
			travelRef={travel}
		/>, boxes.goTo)}
		{createPortal(<HereItem onStreetView={(): void => {
			pause.add('street');
			onStreetView(true);
			onClose();
		}}/>, boxes.here)}
		{createPortal(<FullscreenItem onDone={onClose}/>, boxes.full)}
	</>;
};

export default GameMenu;
