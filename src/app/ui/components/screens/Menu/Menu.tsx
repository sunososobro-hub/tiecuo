import React, {useEffect, useRef, useState} from "react";
import classes from './Menu.scss';
import Menu from "~/app/menu/menuState";
import {getGameStorage} from "~/app/debug";
import SettingsModalPanel from "~/app/ui/components/SettingsModalPanel";
import type {Body, Preview} from "~/app/menu/preview";
import {AgeBands, TransportLabels, describeLife, GearColors, GearLabels, GearParts, rollPlayer, Sex, Who} from "../../../../../lib/game/who";
import {Counties} from "../../../../../lib/game/counties";
import {listGames, resume, setAside} from "../../../../../lib/game/slots";
import {describeSurvivor} from "../../../../../lib/game/hunger";
import {DAY} from "../../../../../street/story";
import {findArt, Probe} from "./reservedArt";
import {Tuning} from "../../../../../lib/game/tuning";

const newSeed = (): number => Math.floor(Math.random() * 1e9);
const oneOf = <T, >(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/**
 * The first version has one person (#499): the choice of county, age and sex, their background and the list of
 * earlier games are hidden, not gone. True brings them back
 */
const FullPeople: boolean = false;
/** Where everybody new wakes, near Taipei 101 (the spot of docs/test-area.md) */
const Spawn = {lat: 25.03306, lon: 121.5633};

// everything is rolled, nothing is picked (#292)
const roll = (): Who => FullPeople ? {
	seed: newSeed(), sex: oneOf<Sex>(['male', 'female']), age: oneOf(AgeBands), county: oneOf(Object.keys(Counties))
} : rollPlayer();

const describeBuild = (weight: number): string => weight < -0.3 ? '偏瘦' : weight > 0.3 ? '壯碩' : '中等身材';

// null until it is known where the picture comes from
const useArt = (file: string, shipped?: string): string => {
	const [url, setUrl] = useState<string>(null);

	useEffect(() => findArt(file, setUrl, () => new Image() as unknown as Probe, shipped), [file, shipped]);

	return url;
};

const Progress: React.FC = () => {
	const [progress, setProgress] = useState(Menu.progress);

	useEffect(() => Menu.listen(setProgress), []);

	return <div className={classes.progress}>
		<div className={classes.bar}><div style={{width: `${progress * 100}%`}}/></div>
		<span>{progress >= 1 ? '準備好了' : `載入中 ${Math.floor(progress * 100)}%`}</span>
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

type Entry = 'continue' | 'start' | 'zombie' | 'settings';

const Lock: React.FC = () => <svg viewBox={'0 0 16 16'} aria-hidden={true}>
	<path d={'M4.5 7V5a3.5 3.5 0 0 1 7 0v2'} fill={'none'} stroke={'currentColor'} strokeWidth={1.8}/>
	<rect x={2.5} y={7} width={11} height={8} rx={1} fill={'currentColor'}/>
</svg>;

const MenuScreen: React.FC = () => {
	const [open, setOpen] = useState(Menu.open);
	const [page, setPage] = useState<'home' | 'choose' | 'continue'>('home');
	const [settings, setSettings] = useState(false);
	const scene = useArt('home-bg.jpg');
	const sign = useArt('tin_sign_title.webp');
	// asked for with the home page, so that they are there when the page is opened (#427)
	const chooseScene = useArt('choose-bg.jpg', null);
	const choosePlate = useArt('choose-panel.webp', null);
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

	// the keys of the game do nothing while these pages are up
	useEffect(() => {
		if (!open) {
			return undefined;
		}

		const hold = (e: KeyboardEvent): void => {
			if (e.code === 'Escape') {
				setSettings(false);
				setReplacing(null);
			}

			e.stopImmediatePropagation();
		};

		window.addEventListener('keydown', hold, true);
		return () => window.removeEventListener('keydown', hold, true);
	}, [open]);

	if (!open) {
		return null;
	}

	const close = (): void => setOpen(false);

	const entry = (name: Entry): React.ButtonHTMLAttributes<HTMLButtonElement> => ({
		className: (selected ?? (games.length > 0 ? 'continue' : 'start')) === name
			? `${classes.item} ${classes.selected}` : classes.item,
		onPointerEnter: (): void => setSelected(name),
		onFocus: (): void => setSelected(name)
	});

	const begin = (who: Who): void => {
		const [, lat, lon] = describeLife(who).town;
		const place = FullPeople ? {lat, lon} : Spawn;

		try {
			setAside(getGameStorage());
		} catch (e) {
			console.warn('The earlier game cannot be put aside', e);
		}

		Menu.close({who, place});
		close();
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
			{sign && <img className={classes.sign} src={sign} alt={'鐵皮末日'} draggable={false}/>}
		</>}
		{page === 'home' && <div className={classes.column}>
			<div className={classes.entries}>
				{games.length > 0 && <button
					{...entry('continue')}
					// the one in play comes first; without one the latest put aside
					onClick={(): void => !FullPeople || games.length === 1 ? goOn(games[0].index) : setPage('continue')}
				>
					繼續
				</button>}
				<button {...entry('start')} onClick={(): void => setPage('choose')}>開始生存</button>
				<button className={classes.item} disabled>
					扮演喪屍
					<small><Lock/>尚未開放</small>
				</button>
				<button className={classes.item} disabled>劇情模式<small><Lock/>開發中</small></button>
				<button className={classes.item} disabled>射殭屍<small><Lock/>開發中</small></button>
				<button {...entry('settings')} onClick={(): void => setSettings(true)}>設定</button>
			</div>
			<Progress/>
			<a className={classes.credit} href={'https://www.openstreetmap.org/copyright'} target={'_blank'} rel={'noreferrer'}>
				地圖 © OpenStreetMap 貢獻者
			</a>
		</div>}
		{page === 'home' && <a className={classes.market} href={'https://game.jovenven.com'}>jovenven 夜市</a>}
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
			onChoose={(who): void => !FullPeople && games.length > 0 ? setReplacing(who) : begin(who)}
		/>}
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
