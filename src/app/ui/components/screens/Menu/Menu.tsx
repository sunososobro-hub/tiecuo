import React, {useEffect, useLayoutEffect, useRef, useState} from "react";
import classes from './Menu.scss';
import Menu, {
	getStartPlace, goToDive, goToIsland, playHomeNext, playInfectNext, playRaceNext, playZombieNext, reloadOffIsland
} from "~/app/menu/menuState";
import {getGameStorage} from "~/app/debug";
import SettingsModalPanel from "~/app/ui/components/SettingsModalPanel";
import type {Body, Preview} from "~/app/menu/preview";
import {AgeBands, TransportLabels, describeLife, GearColors, GearLabels, GearParts, defaultPlayer, Sex, Who} from "../../../../../lib/game/who";
import {Counties} from "../../../../../lib/game/counties";
import {listGames, resume, setAside} from "../../../../../lib/game/slots";
import {describeSurvivor} from "../../../../../lib/game/hunger";
import {DAY} from "../../../../../street/story";
import sideways from "~/app/sideways/sideways";
import ZombieBoard from "./ZombieBoard";
import DuelPanel from "./DuelPanel";
import TitleSign from './TitleSign';
import ModeList, {ModeListKeys} from './ModeList';
import useArt from './useArt';
import {GuessStart, ModeChoice} from './GuessPages';
import {listenGuessEntry} from "../../../../../lib/game/guess";
import {GuessEntry, guessEntry} from "../../../../../lib/game/guessEntry";
import {step} from '~/app/playStats';
import {Tuning} from "../../../../../lib/game/tuning";
import {getCredit, listenCredit} from "../../../../../lib/game/credit";
import {GameMode, listenSceneryTag, listenSurvival, StartPlaces, Survival, survivalEntry} from "../../../../../lib/game/mode";
import {offIslandSearch} from "../../../../../lib/scenery/island";
import {isSeaOpen} from "../../../../../lib/scenery/sea";
import {listenDuel} from "../../../../../lib/game/duel";

const newSeed = (): number => Math.floor(Math.random() * 1e9);
const oneOf = <T, >(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/**
 * There is one person (#499) and nothing is chosen (#734): the page where one chose, the background and the list of
 * earlier games are hidden, not gone. True brings them back
 */
const FullPeople: boolean = false;
/** Driving is hidden for now, not gone (#562). True brings its entry back */
const HasRace: boolean = false;
// everything is rolled, nothing is picked (#292)
const roll = (): Who => FullPeople ? {
	seed: newSeed(), sex: oneOf<Sex>(['male', 'female']), age: oneOf(AgeBands), county: oneOf(Object.keys(Counties))
} : defaultPlayer();

const describeBuild = (weight: number): string => weight < -0.3 ? '偏瘦' : weight > 0.3 ? '壯碩' : '中等身材';

/** 「試玩」 was once said yes to: the warning is not shown again */
const TriedKey = 'tiecuo-trial';
const hasTried = (): boolean => {
	try {
		return localStorage.getItem(TriedKey) !== null;
	} catch (e) {
		return false;
	}
};
const rememberTried = (): void => {
	try {
		localStorage.setItem(TriedKey, '1');
	} catch (e) {
		// not allowed: asked again next time
	}
};

const Progress: React.FC = () => {
	const [progress, setProgress] = useState(Menu.progress);

	useEffect(() => Menu.listen(setProgress), []);

	// gone when all has come, its room stays: the menu does not jump
	return <div className={classes.progress} style={progress >= 1 ? {visibility: 'hidden'} : undefined}>
		<div className={classes.bar}><div style={{width: `${progress * 100}%`}}/></div>
		<span>{`載入中 ${Math.floor(progress * 100)}%`}</span>
	</div>;
};

const CreditLine: React.FC = () => {
	const [{name, url}, setCredit] = useState(getCredit);

	useEffect(() => listenCredit(setCredit), []);

	return <div className={classes.credit}>
		Created by <a href={url} target={'_blank'} rel={'noopener noreferrer'}>{name}</a> on Threads
	</div>;
};

interface ChooseProps {
	// the owner's pictures, null when there is none
	scene: string;
	plate: string;
	onBack: () => void;
	onChoose: (who: Who) => void;
}

const Choose: React.FC<ChooseProps> = ({scene, plate, onBack, onChoose}) => {
	const [who, setWho] = useState<Who>(roll);
	const [body, setBody] = useState<Body>(null);
	const [failed, setFailed] = useState(false);
	const [preview, setPreview] = useState<Preview>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const drag = useRef<number>(null);
	const life = describeLife(who);

	useEffect(() => {
		let made: Preview = null;
		let left = false;

		import('~/app/menu/preview')
			.then(module => module.default(canvas.current))
			.then(result => {
				made = result;

				if (left) {
					made.dispose();
				} else {
					setPreview(made);
				}
			})
			.catch(e => {
				console.warn('The person cannot be shown', e);
				setFailed(true);
			});

		return () => {
			left = true;
			made?.dispose();
		};
	}, []);

	useEffect(() => {
		setBody(null);
		preview?.show(who).then(result => result && setBody(result)).catch(e => {
			console.warn('The person cannot be shown', e);
			setFailed(true);
		});
	}, [preview, who]);

	// read here, not when the module loads: config.json may arrive later (#416)
	const look = Tuning.choose;

	return <div className={classes.choose}>
		{scene && <img className={classes.chooseScene} src={scene} alt={''} draggable={false}/>}
		{look.shade > 0 && <div className={classes.dim} style={{opacity: look.shade}}/>}
		<div
			className={classes.stage}
			onPointerDown={(e): void => {
				drag.current = e.clientX;
				e.currentTarget.setPointerCapture(e.pointerId);
			}}
			onPointerMove={(e): void => {
				if (drag.current !== null) {
					preview?.turn((drag.current - e.clientX) / 90);
					drag.current = e.clientX;
				}
			}}
			onPointerUp={(): void => {
				drag.current = null;
			}}
			onPointerCancel={(): void => {
				drag.current = null;
			}}
		>
			<div className={classes.pedestal} style={{
				'--stand-x': `${look.standX}%`, '--stand-bottom': `${look.standBottom}%`, '--stand-size': look.standSize
			} as React.CSSProperties}/>
			<canvas ref={canvas}/>
			<div className={failed || !body ? classes.wait : classes.hint}>{failed ? '這台裝置畫不出人物' : body ? '左右拖曳可以轉著看' : '人物載入中…'}</div>
		</div>
		<div className={classes.panel} style={{
			'--panel-width': `${look.panelWidth}%`, '--panel-dark': look.panelDark,
			...(plate ? {background: `#222123 url("${plate}") center / cover`} : {})
		} as React.CSSProperties}>
			{FullPeople ? <>
				<h2>你是誰</h2>
				<div className={classes.card}>
					<strong>{life.name}</strong>
					<dl>
						<dt>性別年齡</dt>
						<dd>{who.sex === 'male' ? '男' : '女'}　{life.years} 歲</dd>
						<dt>身高身材</dt>
						<dd>{body ? `${body.height} 公分　${describeBuild(body.weight)}` : '　'}</dd>
						<dt>住址</dt>
						<dd>{who.county}{life.town[0]}</dd>
						<dt>家人</dt>
						<dd>{life.family.length === 0 ? '沒有，一個人住' : life.family.map(
							({relation, name, years}) => `${relation} ${name}（${years}）`
						).join('、')}</dd>
						<dt>交通工具</dt>
						<dd>{TransportLabels[life.transport]}</dd>
					</dl>
				</div>
			</> : <>
				<h2>這身裝備</h2>
				<div className={classes.card}>
					<dl>
						{who.gear && GearParts.map(part => {
							const [name, color] = GearColors[part][who.gear[part]];

							return <React.Fragment key={part}>
								<dt>{GearLabels[part]}</dt>
								<dd><i className={classes.swatch} style={{background: color}}/>{name}色</dd>
							</React.Fragment>;
						})}
					</dl>
				</div>
			</>}
			<div className={classes.actions}>
				<button data-stat='choose-ok' className={classes.pick} onClick={(): void => onChoose(who)}>
					▶&#xFE0E; {FullPeople ? `就是${who.sex === 'male' ? '他' : '她'}了` : '就穿這樣'}
				</button>
				<button data-stat='choose-reroll' onClick={(): void => setWho(roll())}>重骰</button>
				<button data-stat='choose-back' onClick={onBack}>返回</button>
			</div>
		</div>
	</div>;
};

const MenuScreen: React.FC = () => {
	const [open, setOpen] = useState(Menu.open);
	const [set, setSet] = useState<Survival>('hidden');

	useEffect(() => listenSurvival(setSet), []);

	const [sceneryTag, setSceneryTag] = useState('');

	useEffect(() => listenSceneryTag(setSceneryTag), []);

	const survival = survivalEntry(location.search, set);
	const [warning, setWarning] = useState(false);
	/** 「打殭屍」 pressed with a game of it kept or going on: go on with it, or anew (#804) */
	const [asking, setAsking] = useState(false);
	const [page, setPage] = useState<'home' | 'choose' | 'continue'>('home');
	const [settings, setSettings] = useState(false);
	const [board, setBoard] = useState(false);
	const [hasDuel, setHasDuel] = useState(false);
	// an invitation, or 「再玩一場」 after a round
	const [duel, setDuel] = useState(() => /[?&](room|duel)\b/.test(location.search));

	useEffect(() => listenDuel(setHasDuel), []);

	const scene = useArt('home-bg.jpg');
	// asked for with the home page, so that they are there when the page is opened (#427)
	const chooseScene = useArt(FullPeople ? 'choose-bg.jpg' : null, null);
	const choosePlate = useArt(FullPeople ? 'choose-panel.webp' : null, null);
	const [games] = useState(() => {
		try {
			return listGames(getGameStorage());
		} catch (e) {
			return [];
		}
	});

	/** Chosen while somebody is already there: waits for a yes */
	const [replacing, setReplacing] = useState<Who>(null);

	// opened again from the menu of the game (#560): the home page first
	useEffect(() => Menu.listen(() => {
		if (Menu.paused) {
			setPage('home');
			setSettings(false);
			setBoard(false);
			setReplacing(null);
			setWarning(false);
			setAsking(false);
		}

		setOpen(Menu.open);
	}), []);

	/** 「猜地點」 (#1100): which way was chosen, null before */
	const [way, setWay] = useState<GuessEntry>(null);
	const [hasGuess, setHasGuess] = useState(false);

	useEffect(() => listenGuessEntry(setHasGuess), []);

	// only over a fresh home page: a game going on is not asked
	const entry: GuessEntry = Menu.started ? 'zombie' : way ?? guessEntry(location.search, hasGuess);

	const modes = useRef<ModeListKeys>(null);
	/** Something lies over the home page: its list takes no keys */
	const isCovered = useRef(false);
	isCovered.current = entry !== 'zombie' || warning || asking || !!replacing || board || settings || (duel && hasDuel && !Menu.started);

	// the keys of the game do nothing while these pages are up
	useEffect(() => {
		if (!open) {
			return undefined;
		}

		const hold = (e: KeyboardEvent): void => {
			if (e.code === 'Escape') {
				setSettings(false);
				setBoard(false);
				setReplacing(null);
				setWarning(false);
				setAsking(false);
			} else if (!isCovered.current) {
				modes.current?.key(e);
			}

			e.stopImmediatePropagation();
		};

		window.addEventListener('keydown', hold, true);
		return () => window.removeEventListener('keydown', hold, true);
	}, [open]);

	// the home page is seen as the phone is held, everything after it sideways (#973)
	useLayoutEffect(() => sideways.holdUpright(open && page === 'home'), [open, page]);

	useEffect(() => {
		if (open && page === 'home') {
			step('home');
		}
	}, [open, page]);

	if (!open) {
		return null;
	}

	const close = (): void => {
		setOpen(false);
	};

	const begin = (who: Who): void => {
		// a game is going on in this page: the new one starts from a fresh load
		if (Menu.started) {
			playZombieNext(who);
			reloadOffIsland();
			return;
		}

		const [, lat, lon] = describeLife(who).town;
		const place = FullPeople ? {lat, lon} : StartPlaces.zombie;

		try {
			setAside(getGameStorage());
		} catch (e) {
			console.warn('The earlier game cannot be put aside', e);
		}

		Menu.close({who, place});
		close();
	};

	/** With somebody already there, a yes first */
	const choose = (who: Who): void => !FullPeople && (Menu.started || games.length > 0) ? setReplacing(who) : begin(who);

	/** Driving keeps nothing: the kept game is left as it is */
	const play = (mode: GameMode): void => {
		// a game is going on in this page
		if (mode === 'infect' && Menu.started) {
			playInfectNext();
			reloadOffIsland();
			return;
		}

		// the island and the beach do not go away without a fresh load
		if (isSeaOpen()) {
			playRaceNext();
			reloadOffIsland();
			return;
		}

		Menu.close({who: roll(), place: getStartPlace(mode), mode});
		close();
	};

	/** The game of the dead is going on in this page, behind the menu */
	const isPlaying = Menu.started && Menu.mode === 'zombie';
	const hasKept = isPlaying || games.length > 0;

	/** `anew`: 「重新開始」 was chosen, nothing more is asked */
	const playSurvival = (anew: boolean): void => {
		// the browser allows it only during a tap: here, so that the next page is sideways already
		sideways.start();

		// from the game of the dead the kept one is reached over a fresh home page (#756)
		if (Menu.started && Menu.mode !== 'zombie') {
			if (games.length > 0) {
				playHomeNext();
				// without the place in the address, the next load is not taken straight to the map
				location.assign(location.pathname + offIslandSearch(location.search));
			} else {
				begin(roll());
			}
		} else if (FullPeople) {
			setPage('choose');
		} else if (anew) {
			begin(roll());
		} else {
			choose(roll());
		}
	};

	const startSurvival = (anew: boolean): void => {
		if (survival === 'trial' && !hasTried()) {
			setWarning(true);
		} else {
			playSurvival(anew);
		}
	};

	const goOn = (index: number): void => {
		try {
			resume(getGameStorage(), index);
		} catch (e) {
			console.warn('The earlier game cannot be taken up', e);
		}

		Menu.close({});
		close();
	};

	/** The modes of the home page, in the order shown: a new one is a new line here */
	const homeModes: PartmoorMode[] = [{
		id: 'infect', label: '當殭屍', sub: '▶\uFE0E 點這裡開始', stat: 'home-infect', onPick: (): void => {
			sideways.start();
			play('infect');
		}
	}, {
		id: 'resume', label: '繼續', stat: 'home-resume', hidden: !Menu.started, onPick: (): void => {
			sideways.start();
			Menu.back();
		}
	}, {
		id: 'race', label: '飆車', stat: 'home-race', hidden: !HasRace, onPick: (): void => play('race')
	}, {
		// still being made (#804): the whole row can be hidden by the settings
		id: 'survival', label: '打殭屍', sub: survival === 'trial' ? '開發中' : '', stat: 'home-survival',
		hidden: survival === 'hidden', onPick: (): void => {
			if (!hasKept) {
				startSurvival(false);
			} else {
				setAsking(true);
			}
		}
	}, {
		id: 'relax', label: '風景', sub: sceneryTag, stat: 'home-relax', onPick: goToIsland
	}, {
		id: 'dive', label: '浮潛', sub: '綠島', stat: 'home-dive', onPick: goToDive
	}, {
		id: 'duel', label: '雙人連線', sub: '測試中', hidden: !hasDuel, onPick: (): void => {
			// a game is going on in this page: a room starts from a fresh load
			if (Menu.started) {
				location.assign(`${location.pathname}?duel`);
			} else {
				setDuel(true);
			}
		}
	}, {
		id: 'board', label: '排行榜', stat: 'home-board', onPick: (): void => setBoard(true)
	}, {
		id: 'settings', label: '設定', stat: 'home-settings', onPick: (): void => setSettings(true)
	}];

	return <div className={classes.menu + ' ' + classes[`menu--${page}`]}>
		<div className={classes.backdrop}/>
		{/* the key visual is reserved, not MIT: src/resources/reserved (#328, #424) */}
		{page !== 'choose' && <>
			<div className={classes.art}>
				{scene && <img className={classes.scene} src={scene} alt={''} draggable={false}/>}
			</div>
			{page === 'home' && <div className={classes.shade}/>}
			<TitleSign className={classes.sign}/>
		</>}
		{page === 'home' && <div className={classes.column}>
			<p className={classes.tagline}>當第一個殭屍，把附近的人都咬成同伴</p>
			<ModeList ref={modes} className={classes.modes} items={homeModes} footer={<div className={classes.foot}>
				<Progress/>
				<CreditLine/>
			</div>}/>
		</div>}
		{/* the age rating and the notice (#817): over nothing that is pressed */}
		{page === 'home' && <>
			<span className={classes.rating} role={'img'} aria-label={'輔15 級'}>輔<b>15</b></span>
			<span className={classes.notice}>純屬虛構</span>
		</>}
		{page === 'home' && <a data-stat='home-market' className={classes.market} href={'https://game.jovenven.com'}>VenGame</a>}
		{page === 'continue' && <div className={classes.home}>
			<h2>接著過誰的日子</h2>
			<div className={classes.games}>
				{games.map(({index, game}) => {
					const life = game.who && describeLife(game.who);

					return <button data-stat='continue-game' key={index} onClick={(): void => goOn(index)}>
						<strong>{life ? `${life.name}（${game.who.county}${life.town[0]}）` : '原來那個人'}</strong>
						<small>{describeSurvivor(game.survivor, DAY)}</small>
					</button>;
				})}
				<button data-stat='continue-back' onClick={(): void => setPage('home')}>返回</button>
			</div>
		</div>}
		{page === 'choose' && <Choose
			scene={chooseScene} plate={choosePlate} onBack={(): void => setPage('home')}
			onChoose={choose}
		/>}
		{page === 'home' && entry === 'choose' && <ModeChoice
			onZombie={(): void => setWay('zombie')} onGuess={(): void => setWay('guess')}
		/>}
		{page === 'home' && entry === 'guess' && <GuessStart
			onStart={(): void => {
				sideways.start();
				Menu.close({who: roll(), place: StartPlaces.guess, mode: 'guess'});
				close();
			}}
			onBack={(): void => setWay(hasGuess ? 'choose' : 'zombie')}
		/>}
		{warning && <div className={classes.confirm} role={'dialog'} aria-modal={true}>
			<div>
				<p>這個模式還在做，會有 bug，先玩玩看。</p>
				<button data-stat='trial-yes' className={classes.pick} onClick={(): void => {
					rememberTried();
					setWarning(false);
					playSurvival(hasKept);
				}}>試玩</button>
				<button data-stat='trial-cancel' onClick={(): void => setWarning(false)}>取消</button>
			</div>
		</div>}
		{asking && <div className={classes.confirm} role={'dialog'} aria-modal={true}>
			<div>
				<p>打殭屍的進度還在。</p>
				<button data-stat='survival-resume' className={classes.pick} onClick={(): void => {
					setAsking(false);
					sideways.start();

					if (isPlaying) {
						Menu.back();
					} else if (!FullPeople || games.length === 1) {
						goOn(games[0].index);
					} else {
						setPage('continue');
					}
				}}>繼續</button>
				<button data-stat='survival-restart' onClick={(): void => {
					setAsking(false);
					startSurvival(true);
				}}>重新開始</button>
				<button data-stat='survival-cancel' onClick={(): void => setAsking(false)}>取消</button>
			</div>
		</div>}
		{replacing && <div className={classes.confirm} role={'dialog'} aria-modal={true}>
			<div>
				<p>已經有一個人在過日子了。<br/>換成新的？</p>
				<button data-stat='replace-yes' className={classes.pick} onClick={(): void => begin(replacing)}>換掉，重新開始</button>
				<button data-stat='replace-cancel' onClick={(): void => setReplacing(null)}>取消</button>
			</div>
		</div>}
		{board && page === 'home' && <ZombieBoard onClose={(): void => setBoard(false)}/>}
		{duel && hasDuel && page === 'home' && !Menu.started && <DuelPanel onClose={(): void => setDuel(false)} onAlone={(): void => {
			setDuel(false);
			sideways.start();
			play('infect');
		}}/>}
		{settings && <SettingsModalPanel onClose={(): void => setSettings(false)}/>}
	</div>;
};

export default React.memo(MenuScreen);
