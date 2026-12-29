import React, {useEffect, useRef, useState} from "react";
import classes from './Menu.scss';
import Menu, {playHomeNext, playInfectNext, playZombieNext, getStartPlace} from "~/app/menu/menuState";
import {getGameStorage} from "~/app/debug";
import SettingsModalPanel from "~/app/ui/components/SettingsModalPanel";
import type {Body, Preview} from "~/app/menu/preview";
import {AgeBands, TransportLabels, describeLife, GearColors, GearLabels, GearParts, defaultPlayer, Sex, Who} from "../../../../../lib/game/who";
import {Counties} from "../../../../../lib/game/counties";
import {listGames, resume, setAside} from "../../../../../lib/game/slots";
import {describeSurvivor} from "../../../../../lib/game/hunger";
import {DAY} from "../../../../../street/story";
import sideways from "~/app/sideways/sideways";
import ComputerHint, {dropComputerHint} from "./ComputerHint";
import {findArt, Probe} from "./reservedArt";
import {Tuning} from "../../../../../lib/game/tuning";
import {getCredit, listenCredit} from "../../../../../lib/game/credit";
import {GameMode, listenSurvival, StartPlaces, Survival, survivalEntry} from "../../../../../lib/game/mode";

const newSeed = (): number => Math.floor(Math.random() * 1e9);
const oneOf = <T, >(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/**
 * There is one person (#499) and nothing is chosen (#734): the page where one chose, the background and the list of
 * earlier games are hidden, not gone. True brings them back
 */
const FullPeople: boolean = false;
/** Driving and strolling are hidden for now, not gone (#562). True brings their two entries back */
const MoreModes: boolean = false;
// everything is rolled, nothing is picked (#292)
const roll = (): Who => FullPeople ? {
	seed: newSeed(), sex: oneOf<Sex>(['male', 'female']), age: oneOf(AgeBands), county: oneOf(Object.keys(Counties))
} : defaultPlayer();

const describeBuild = (weight: number): string => weight < -0.3 ? '偏瘦' : weight > 0.3 ? '壯碩' : '中等身材';

// null until it is known where the picture comes from
const useArt = (file: string, shipped?: string): string => {
	const [url, setUrl] = useState<string>(null);

	useEffect(() => file ? findArt(file, setUrl, () => new Image() as unknown as Probe, shipped) : undefined,
		[file, shipped]);

	return url;
};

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
				<button className={classes.pick} onClick={(): void => onChoose(who)}>
					▶&#xFE0E; {FullPeople ? `就是${who.sex === 'male' ? '他' : '她'}了` : '就穿這樣'}
				</button>
				<button onClick={(): void => setWho(roll())}>重骰</button>
				<button onClick={onBack}>返回</button>
			</div>
		</div>
	</div>;
};

type Entry = 'continue' | GameMode | 'settings';

const MenuScreen: React.FC = () => {
	const [open, setOpen] = useState(Menu.open);
	const [set, setSet] = useState<Survival>('hidden');

	useEffect(() => listenSurvival(setSet), []);

	const survival = survivalEntry(location.search, set);
	const [warning, setWarning] = useState(false);
	const [page, setPage] = useState<'home' | 'choose' | 'continue'>('home');
	const [settings, setSettings] = useState(false);
	const scene = useArt('home-bg.jpg');
	const sign = useArt('tin_sign_title.webp');
	// asked for with the home page, so that they are there when the page is opened (#427)
	const chooseScene = useArt(FullPeople ? 'choose-bg.jpg' : null, null);
	const choosePlate = useArt(FullPeople ? 'choose-panel.webp' : null, null);
	// the entry with the triangle before it: the one last pointed at, at first the first one
	const [selected, setSelected] = useState<Entry>(null);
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
			setReplacing(null);
			setWarning(false);
			setSelected(null);
		}

		setOpen(Menu.open);
	}), []);

	// the keys of the game do nothing while these pages are up
	useEffect(() => {
		if (!open) {
			return undefined;
		}

		const hold = (e: KeyboardEvent): void => {
			if (e.code === 'Escape') {
				setSettings(false);
				setReplacing(null);
				setWarning(false);
			}

			e.stopImmediatePropagation();
		};

		window.addEventListener('keydown', hold, true);
		return () => window.removeEventListener('keydown', hold, true);
	}, [open]);

	if (!open) {
		return null;
	}

	const close = (): void => {
		dropComputerHint();
		setOpen(false);
	};

	// the one in play comes first. Kept games are those of the survival game: below it, never the main button (#792)
	const keptGame = !Menu.started && survival !== 'hidden' && games.length > 0;
	const usual: Entry = Menu.started ? 'continue' : 'infect';

	const entry = (name: Entry): React.ButtonHTMLAttributes<HTMLButtonElement> => ({
		className: (selected ?? usual) === name
			? `${classes.item} ${classes.selected}` : classes.item,
		onPointerEnter: (): void => setSelected(name),
		onFocus: (): void => setSelected(name)
	});

	const begin = (who: Who): void => {
		// a game is going on in this page: the new one starts from a fresh load
		if (Menu.started) {
			playZombieNext(who);
			location.reload();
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

	/** Driving and strolling keep nothing: the kept game is left as it is */
	const play = (mode: GameMode): void => {
		// a game is going on in this page
		if (mode === 'infect' && Menu.started) {
			playInfectNext();
			location.reload();
			return;
		}

		Menu.close({who: roll(), place: getStartPlace(mode), mode});
		close();
	};

	const playSurvival = (): void => {
		// the browser allows it only during a tap: here, so that the next page is sideways already
		sideways.start();

		// from the game of the dead the kept one is reached over a fresh home page (#756)
		if (Menu.started && Menu.mode !== 'zombie') {
			if (games.length > 0) {
				playHomeNext();
				// without the place in the address, the next load is not taken straight to the map
				location.assign(location.pathname + location.search);
			} else {
				begin(roll());
			}
		} else if (FullPeople) {
			setPage('choose');
		} else {
			choose(roll());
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

	return <div className={classes.menu + ' ' + classes[`menu--${page}`]}>
		<div className={classes.backdrop}/>
		{/* the key visual and the sign are reserved, not MIT: src/resources/reserved (#328, #424) */}
		{page !== 'choose' && <>
			<div className={classes.art}>
				{scene && <img className={classes.scene} src={scene} alt={''} draggable={false}/>}
			</div>
			{page === 'home' && <div className={classes.shade}/>}
			{sign && <img className={classes.sign} src={sign} alt={'屍戰鬼島'} draggable={false}/>}
		</>}
		{page === 'home' && <div className={classes.column}>
			<div className={classes.entries}>
				{Menu.started && <button
					{...entry('continue')}
					onClick={(): void => {
						sideways.start();
						Menu.back();
					}}
				>
					繼續
				</button>}
				<button {...entry('infect')} onClick={(): void => {
					sideways.start();
					play('infect');
				}}>當殭屍</button>
				{MoreModes && <>
					<button {...entry('race')} onClick={(): void => play('race')}>飆車</button>
					<button {...entry('relax')} onClick={(): void => play('relax')}>療育</button>
				</>}
				<button {...entry('settings')} onClick={(): void => setSettings(true)}>設定</button>
			</div>
			<Progress/>
			<ComputerHint/>
			{/* over the credit, which stays at the foot: config.json coming late moves nothing else (#792) */}
			{survival !== 'hidden' && <div className={`${classes.survival} ${classes[`survival--${survival}`]}`}>
				<button {...entry('zombie')} onClick={(): void => {
					if (survival === 'trial' && !hasTried()) {
						setWarning(true);
					} else {
						playSurvival();
					}
				}}>打殭屍{survival === 'trial' && <small>開發中</small>}</button>
				{keptGame && <button {...entry('continue')} onClick={(): void => {
					sideways.start();

					if (!FullPeople || games.length === 1) {
						goOn(games[0].index);
					} else {
						setPage('continue');
					}
				}}>繼續<small>打殭屍的進度</small></button>}
			</div>}
			<CreditLine/>
		</div>}
		{/* the age rating and the notice (#817): in the free corner, over nothing that is pressed */}
		{page === 'home' && <div className={classes.notice}>
			<span>純屬虛構</span>
			<span className={classes.rating} role={'img'} aria-label={'輔15 級'}>輔<b>15</b></span>
		</div>}
		{page === 'home' && <a className={classes.market} href={'https://game.jovenven.com'}>VenGame</a>}
		{page === 'continue' && <div className={classes.home}>
			<h2>接著過誰的日子</h2>
			<div className={classes.games}>
				{games.map(({index, game}) => {
					const life = game.who && describeLife(game.who);

					return <button key={index} onClick={(): void => goOn(index)}>
						<strong>{life ? `${life.name}（${game.who.county}${life.town[0]}）` : '原來那個人'}</strong>
						<small>{describeSurvivor(game.survivor, DAY)}</small>
					</button>;
				})}
				<button onClick={(): void => setPage('home')}>返回</button>
			</div>
		</div>}
		{page === 'choose' && <Choose
			scene={chooseScene} plate={choosePlate} onBack={(): void => setPage('home')}
			onChoose={choose}
		/>}
		{warning && <div className={classes.confirm} role={'dialog'} aria-modal={true}>
			<div>
				<p>這個模式還在做，會有 bug，先玩玩看。</p>
				<button className={classes.pick} onClick={(): void => {
					rememberTried();
					setWarning(false);
					playSurvival();
				}}>試玩</button>
				<button onClick={(): void => setWarning(false)}>取消</button>
			</div>
		</div>}
		{replacing && <div className={classes.confirm} role={'dialog'} aria-modal={true}>
			<div>
				<p>已經有一個人在過日子了。<br/>換成新的？</p>
				<button className={classes.pick} onClick={(): void => begin(replacing)}>換掉，重新開始</button>
				<button onClick={(): void => setReplacing(null)}>取消</button>
			</div>
		</div>}
		{settings && <SettingsModalPanel onClose={(): void => setSettings(false)}/>}
	</div>;
};

export default React.memo(MenuScreen);
