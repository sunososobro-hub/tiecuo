import React, {useEffect, useRef, useState} from "react";
import classes from './Menu.scss';
import Menu from "~/app/menu/menuState";
import ModelLibrary from "~/app/world/ModelLibrary";
import SettingsModalPanel from "~/app/ui/components/SettingsModalPanel";
import type {Body, Preview} from "~/app/menu/preview";
import {AgeBand, AgeBands, AgeLabels, describeLife, Sex, Who} from "../../../../../lib/game/who";
import {Counties} from "../../../../../lib/game/counties";
import {listGames, resume, setAside} from "../../../../../lib/game/slots";
import {describeSurvivor} from "../../../../../lib/game/hunger";
import {DAY} from "../../../../../street/story";

const Backdrops = 'styles/taiwan/realistic/backdrops/';

/** A picture from the model library, as an address for the page; empty until it has come */
function useLibraryPicture(name: string): string {
	const [url, setUrl] = useState('');

	useEffect(() => {
		ModelLibrary.loadNewest(Backdrops + name)
			.then(file => setUrl(URL.createObjectURL(new Blob([file], {type: 'image/webp'}))))
			.catch(e => console.warn('No backdrop', e));
	}, []);

	return url;
}

const newSeed = (): number => Math.floor(Math.random() * 1e9);
const oneOf = <T, >(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

const describeBuild = (weight: number): string => weight < -0.3 ? '偏瘦' : weight > 0.3 ? '壯碩' : '中等身材';

const Progress: React.FC = () => {
	const [progress, setProgress] = useState(Menu.progress);

	useEffect(() => Menu.listen(setProgress), []);

	return <div className={classes.progress}>
		<div className={classes.bar}><div style={{width: `${progress * 100}%`}}/></div>
		<span>{progress >= 1 ? '準備好了' : `載入中 ${Math.floor(progress * 100)}%`}</span>
	</div>;
};

const Choose: React.FC<{onBack: () => void; onChoose: (who: Who) => void}> = ({onBack, onChoose}) => {
	const [who, setWho] = useState<Who>(() => ({
		seed: newSeed(), sex: oneOf<Sex>(['male', 'female']), age: oneOf(AgeBands), county: '桃園市'
	}));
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
	}, [preview, who.seed, who.sex, who.age]);

	const change = (part: Partial<Who>): void => setWho(current => ({...current, ...part}));
	const options = <T extends string>(label: string, list: readonly T[], names: Record<T, string>, value: T, set: (next: T) => void): React.ReactNode => (
		<div className={classes.row}>
			<span>{label}</span>
			<div className={classes.options}>
				{list.map(item => (
					<button key={item} className={item === value ? classes.on : ''} aria-pressed={item === value} onClick={(): void => set(item)}>
						{names[item]}
					</button>
				))}
			</div>
		</div>
	);

	return <div className={classes.choose}>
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
			<div className={classes.pedestal}/>
			<canvas ref={canvas}/>
			<div className={classes.hint}>{failed ? '這台裝置畫不出人物' : body ? '左右拖曳可以轉著看' : '人物載入中…'}</div>
		</div>
		<div className={classes.panel}>
			<h2>你是誰</h2>
			<div className={classes.picks}>
				<div className={classes.row}>
					<span>縣市</span>
					<select value={who.county} aria-label={'縣市'} onChange={(e): void => change({county: e.target.value})}>
						{Object.keys(Counties).map(county => <option key={county}>{county}</option>)}
					</select>
				</div>
				{options('年紀', AgeBands, AgeLabels, who.age, (age: AgeBand) => change({age}))}
				{options('性別', ['male', 'female'] as const, {male: '男', female: '女'}, who.sex, (sex: Sex) => change({sex}))}
			</div>
			<div className={classes.card}>
				<strong>{life.name}</strong>
				<div>{life.years} 歲{body && `　${body.height} 公分　${describeBuild(body.weight)}`}</div>
				<div>住在 {who.county}{life.town[0]}</div>
			</div>
			<div className={classes.actions}>
				<button onClick={(): void => change({seed: newSeed()})}>重骰</button>
				<button className={classes.main} onClick={(): void => onChoose(who)}>就是他了</button>
				<button className={classes.back} onClick={onBack}>返回</button>
			</div>
		</div>
	</div>;
};

const MenuScreen: React.FC = () => {
	const [open, setOpen] = useState(Menu.open);
	const [page, setPage] = useState<'home' | 'choose' | 'continue'>('home');
	const [settings, setSettings] = useState(false);
	const [games] = useState(() => {
		try {
			return listGames(localStorage);
		} catch (e) {
			return [];
		}
	});
	const backdrop = useLibraryPicture('tin_shed_street_dusk.webp');
	const sign = useLibraryPicture('tin_sign_title.webp');

	// the keys of the game do nothing while these pages are up
	useEffect(() => {
		if (!open) {
			return undefined;
		}

		const hold = (e: KeyboardEvent): void => {
			if (e.code === 'Escape') {
				setSettings(false);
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

	const begin = (who: Who): void => {
		const [, lat, lon] = describeLife(who).town;

		try {
			setAside(localStorage);
		} catch (e) {
			console.warn('The earlier game cannot be put aside', e);
		}

		Menu.close({who, place: {lat, lon}});
		close();
	};

	const goOn = (index: number): void => {
		try {
			resume(localStorage, index);
		} catch (e) {
			console.warn('The earlier game cannot be taken up', e);
		}

		Menu.close({});
		close();
	};

	return <div className={classes.menu + ' ' + classes[`menu--${page}`]}>
		<div className={classes.backdrop} style={backdrop ? {backgroundImage: `url(${backdrop})`} : {}}/>
		{page === 'home' && <div className={classes.home}>
			<h1 className={backdrop ? classes.painted : ''}>
				{sign ? <img src={sign} alt={'鐵皮末日'}/> : '鐵皮末日'}
			</h1>
			<div className={classes.buttons}>
				{games.length > 0 && <button
					className={classes.main}
					onClick={(): void => games.length === 1 ? goOn(games[0].index) : setPage('continue')}
				>
					繼續
				</button>}
				<button className={games.length > 0 ? '' : classes.main} onClick={(): void => setPage('choose')}>開始生存</button>
				<button disabled>扮演喪屍<small>還沒開放</small></button>
				<button onClick={(): void => setSettings(true)}>設定</button>
			</div>
			<Progress/>
			<a className={classes.credit} href={'https://www.openstreetmap.org/copyright'} target={'_blank'} rel={'noreferrer'}>
				地圖 © OpenStreetMap 貢獻者
			</a>
		</div>}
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
		{page === 'choose' && <Choose onBack={(): void => setPage('home')} onChoose={begin}/>}
		{settings && <SettingsModalPanel onClose={(): void => setSettings(false)}/>}
	</div>;
};

export default React.memo(MenuScreen);
