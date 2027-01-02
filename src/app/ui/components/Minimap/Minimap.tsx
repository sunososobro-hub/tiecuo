// 自己寫 minimap：partmoor 倉庫這次排程沒有權限，沒有現成的網頁套件合用（so 哥 12-25 21:10 快搜）；之後搬成 partmoor 零件
import React, {useCallback, useContext, useEffect, useRef, useState} from "react";
import {ActionsContext} from "~/app/ui/UI";
import {getPlaces, Place} from "~/lib/game/survival";
import {getRadar, onRadar, Point} from "~/lib/game/radar";
import {getGuide, onGuide} from "~/lib/game/mapGuide";
import {getOwnSpot, getTrack, onRiding} from "~/lib/game/whereabouts";
import {findRoadName, joinPlace} from "~/lib/game/roadName";
import Menu from "~/app/menu/menuState";
import gameHud from "~/app/gameHud";
import MapTiles, {drawMark, drawMe, drawTrack, OwnMark, toTile} from "./mapTiles";
import {drawGuideNear, drawWay} from "./guideMarks";
import getTownName from "./townName";
import KeptGround from "./keptGround";
import BigMap from "./BigMap";
import MathUtils from "~/lib/math/MathUtils";
import {IoMapOutline} from "react-icons/io5";
import styles from './Minimap.scss';
import {pressed} from '~/app/playStats';

/** Metres from the centre of the map to the edge of the drawn ground */
const Range = 180;
/** Canvas pixels, shown smaller by CSS */
const Size = 320;
/** Width of the ring around the ground, kept for the four directions: place marks stay inside it */
const Ring = 38;
const GroundRadius = Size / 2 - Ring;
/** Where one is called is looked up this often, ms; a road farther off than this is not the one one is on, metres */
const NameEvery = 2000;
const OnRoad = 25;
/** Degrees clockwise from north */
const Directions: [string, number][] = [['東', 90], ['南', 180], ['西', 270], ['北', 0]];

const Marks: Record<Place['kind'], {letter: string; color: string}> = {
	food: {letter: '食', color: '#e08a2b'},
	medicine: {letter: '藥', color: '#2f9e63'},
	water: {letter: '水', color: '#2f7fd0'},
	hospital: {letter: '醫', color: '#d04545'},
	police: {letter: '警', color: '#4b55b8'},
	school: {letter: '學', color: '#8a5ab0'},
	hardware: {letter: '五', color: '#8d6e63'},
	military: {letter: '營', color: '#556b2f'}
};

/** A round map that turns with the view: what is ahead is up. A click turns the view back to north */
const Minimap: React.FC = () => {
	const actions = useContext(ActionsContext);
	const canvas = useRef<HTMLCanvasElement>(null);
	const ground = useRef<MapTiles>(null);

	ground.current ??= new MapTiles();

	// it shows itself at the wheel (#1401) and is away on foot (#380), until one asks for the other
	const [asked, setAsked] = useState<boolean>(null);
	const [isRiding, setRiding] = useState<boolean>(false);
	// #807: while playing the first of the dead it is always there, with everybody near on it
	const [isHunt, setHunt] = useState<boolean>(false);
	// a game that leads somewhere has it on foot as well (#1148)
	const [isLed, setLed] = useState<boolean>(false);
	const [isBig, setBig] = useState<boolean>(false);
	const [place, setPlace] = useState<string>('');
	const shown = isHunt || (asked ?? (isRiding || isLed));
	const latest = useRef({shown, isHunt, isBig});
	const isRidingNow = useRef(isRiding);

	latest.current = {shown, isHunt, isBig};
	isRidingNow.current = isRiding;

	const closeBig = useCallback((): void => setBig(false), []);

	useEffect(() => onRadar(setHunt), []);

	useEffect(() => onGuide(setLed), []);

	useEffect(() => onRiding(value => {
		setRiding(value);
		setAsked(null);
	}), []);

	useEffect(() => {
		const press = (e: KeyboardEvent): void => {
			const typing = e.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(e.target.tagName);

			if (typing || e.repeat || e.ctrlKey || e.metaKey || Menu.open || Menu.mode === 'guess' ||
				// all but the picture is put away (#1405)
				document.documentElement.classList.contains('photo-on')) {
				return;
			}

			if (e.code === 'Period' && !latest.current.isBig) {
				setAsked(!latest.current.shown);
				pressed('minimap');
			} else if (e.code === 'Comma' && !latest.current.isHunt && (latest.current.isBig || !gameHud.isPaused && actions.getStreetViewpoint())) {
				setBig(!latest.current.isBig);
				pressed('map-big');
			}
		};
		window.addEventListener('keydown', press);
		return () => window.removeEventListener('keydown', press);
	}, []);

	const isNamed = shown && !isHunt || isBig;

	// what stands under the map
	useEffect(() => {
		if (!isNamed) {
			return undefined;
		}

		let isGone = false;
		const look = async (): Promise<void> => {
			const view = actions.getStreetViewpoint();

			if (!view) {
				return;
			}

			const {x, y} = MathUtils.degrees2meters(view.lat, view.lon);
			const {roads, x: inX, y: inY} = ground.current.getNamed(toTile({x, z: y}));
			const metres = 40075016.68 / 2 ** 16 * Math.cos(MathUtils.toRad(view.lat));
			const town = await getTownName(view.lat, view.lon);

			if (!isGone) {
				setPlace(joinPlace(findRoadName(roads, inX, inY, OnRoad / metres), town));
			}
		};
		const timer = window.setInterval(look, NameEvery);

		look();

		return () => {
			isGone = true;
			window.clearInterval(timer);
		};
	}, [isNamed]);

	useEffect(() => {
		// the canvas is only there while the map is shown
		if (!shown) {
			return undefined;
		}

		const context = canvas.current.getContext('2d');
		// for a game that leads somewhere (#1148): what was drawn last, and the ground
		const kept = new KeptGround(GroundRadius);
		let drawn = '';

		const draw = (): void => {
			const view = actions.getViewpoint();

			canvas.current.style.visibility = view ? 'visible' : 'hidden';

			if (!view) {
				return;
			}

			const here = MathUtils.degrees2meters(view.lat, view.lon);
			const centre = toTile({x: here.x, z: here.y});
			const metres = 40075016.68 / 2 ** 16 * Math.cos(view.lat * Math.PI / 180);
			const guide = getGuide();
			const scale = GroundRadius / (guide?.range ?? Range) * metres;
			const heading = view.heading * Math.PI / 180;

			// there it is on the screen on foot as well: standing still, nothing is drawn again. The time is for tiles that did not come
			if (guide) {
				const track = getTrack();
				const now = [
					Math.round(centre.x * scale), Math.round(centre.y * scale), Math.round(view.heading), scale.toFixed(0),
					guide.stamp, ground.current.version, track.length, Math.floor(performance.now() / 5000)
				].join();

				if (now === drawn) {
					return;
				}

				drawn = now;
			}

			context.setTransform(1, 0, 0, 1, 0, 0);
			context.clearRect(0, 0, Size, Size);
			context.save();
			context.beginPath();
			context.arc(Size / 2, Size / 2, GroundRadius, 0, Math.PI * 2);
			context.clip();
			context.translate(Size / 2, Size / 2);
			context.rotate(-heading);

			if (guide) {
				kept.draw(context, ground.current, centre, scale, metres, ground.current.version);
			}

			context.scale(scale, scale);
			context.translate(-centre.x, -centre.y);

			if (!guide) {
				ground.current.draw(context, centre, 1, 1, metres);
			}

			drawTrack(context, getTrack(), 4 / metres);

			if (guide) {
				drawWay(context, guide, 9 / scale);
			}

			context.restore();
			context.font = 'bold 18px system-ui, sans-serif';
			context.textAlign = 'center';
			context.textBaseline = 'middle';

			const mark = (dx: number, dy: number, text: string, color: string): void => (
				drawMark(context, Size / 2 + dx, Size / 2 + dy, text, color)
			);
			const rim = GroundRadius - 15;
			const offset = (x: number, y: number): [number, number] => [
				(x * Math.cos(heading) + y * Math.sin(heading)) * scale,
				(y * Math.cos(heading) - x * Math.sin(heading)) * scale
			];
			// Those in range are all drawn; of a kind with none in range, the nearest sits on the rim
			const far = new Map<Place['kind'], {dx: number; dy: number; distance: number}>();
			const seen = new Set<Place['kind']>();

			const radar = getRadar();

			// where food and guns are is nothing to the dead
			for (const place of radar || guide ? [] : getPlaces()) {
				const spot = MathUtils.degrees2meters(place.lat, place.lon);
				const at = toTile({x: spot.x, z: spot.y});
				const [dx, dy] = offset(at.x - centre.x, at.y - centre.y);
				const distance = Math.hypot(dx, dy);

				if (distance <= rim) {
					seen.add(place.kind);
					mark(dx, dy, Marks[place.kind].letter, Marks[place.kind].color);
				} else if (!far.has(place.kind) || distance < far.get(place.kind).distance) {
					far.set(place.kind, {dx, dy, distance});
				}
			}

			for (const [kind, {dx, dy, distance}] of Array.from(far)) {
				if (!seen.has(kind)) {
					mark(dx / distance * rim, dy / distance * rim, Marks[kind].letter, Marks[kind].color);
				}
			}

			if (guide) {
				drawGuideNear(context, guide, spot => {
					const at = toTile(spot);

					return offset(at.x - centre.x, at.y - centre.y);
				}, Size / 2, rim);
			}

			const own = isRidingNow.current || guide ? null : getOwnSpot();

			// the vehicle one is not in: on the rim when it is farther than this map goes
			if (own) {
				const at = toTile(own);
				const [dx, dy] = offset(at.x - centre.x, at.y - centre.y);
				const share = Math.min(1, rim / Math.hypot(dx, dy));

				mark(dx * share, dy * share, ...OwnMark);
			}

			if (radar) {
				const place = (point: Point): [number, number] => {
					const at = toTile(point);

					return offset(at.x - centre.x, at.y - centre.y);
				};
				const dot = (one: Point, color: string, isDead: boolean): void => {
					const [dx, dy] = place(one);

					if (Math.hypot(dx, dy) > GroundRadius - 8) {
						return;
					}

					context.fillStyle = color;
					context.strokeStyle = isDead ? '#000' : 'rgba(0, 0, 0, 0.35)';
					context.lineWidth = isDead ? 4 : 2;
					context.beginPath();
					context.arc(Size / 2 + dx, Size / 2 + dy, 7, 0, Math.PI * 2);
					context.stroke();
					context.fill();
				};

				// a ring that grows where one of them has just cried (#811)
				for (const cry of radar.cries ?? []) {
					const [dx, dy] = place(cry);

					if (Math.hypot(dx, dy) <= GroundRadius) {
						context.strokeStyle = `rgba(255, 176, 42, ${cry.fresh})`;
						context.lineWidth = 7;
						context.beginPath();
						context.arc(Size / 2 + dx, Size / 2 + dy, 12 + 26 * (1 - cry.fresh), 0, Math.PI * 2);
						context.stroke();
					}
				}

				radar.living.forEach(one => dot(one, '#5ee07a', false));
				radar.dead.forEach(one => dot(one, '#ff4b3a', true));

				const [dx, dy] = radar.lead ? place(radar.lead) : [0, 0];

				// the way to the nearest of the last few, off this map
				if (Math.hypot(dx, dy) > GroundRadius - 8) {
					context.save();
					context.translate(Size / 2, Size / 2);
					context.rotate(Math.atan2(dx, -dy));
					context.fillStyle = '#5ee07a';
					context.strokeStyle = '#10240f';
					context.lineWidth = 4;
					context.beginPath();
					context.moveTo(0, 4 - GroundRadius);
					context.lineTo(18, 32 - GroundRadius);
					context.lineTo(-18, 32 - GroundRadius);
					context.closePath();
					context.stroke();
					context.fill();
					context.restore();
				}
			}

			// The directions turn with the view, on their own ring; north stands out
			context.font = 'bold 28px system-ui, sans-serif';

			for (const [text, degrees] of Directions) {
				const angle = degrees * Math.PI / 180 - heading;
				const x = Size / 2 + Math.sin(angle) * (Size / 2 - Ring / 2);
				const y = Size / 2 - Math.cos(angle) * (Size / 2 - Ring / 2);

				if (text === '北') {
					context.fillStyle = '#e0362c';
					context.beginPath();
					context.arc(x, y, Ring / 2, 0, Math.PI * 2);
					context.fill();
				}

				context.fillStyle = text === '北' ? '#fff' : '#e8e4d8';
				context.fillText(text, x, y + 2);
			}

			// short marks between the four directions (#300)
			context.strokeStyle = 'rgba(232, 228, 216, 0.8)';
			context.lineWidth = 3;

			for (let degrees = 30; degrees < 360; degrees += 30) {
				if (degrees % 90 !== 0) {
					const angle = degrees * Math.PI / 180 - heading;
					context.beginPath();
					context.moveTo(Size / 2 + Math.sin(angle) * (GroundRadius + 6), Size / 2 - Math.cos(angle) * (GroundRadius + 6));
					context.lineTo(Size / 2 + Math.sin(angle) * (GroundRadius + 18), Size / 2 - Math.cos(angle) * (GroundRadius + 18));
					context.stroke();
				}
			}

			// the player, always pointing up
			context.save();
			context.translate(Size / 2, Size / 2);
			drawMe(context);
			context.restore();
		};

		const timer = window.setInterval(draw, 100);

		return () => window.clearInterval(timer);
	}, [shown]);

	const openBig = (): void => {
		if (actions.getStreetViewpoint()) {
			setBig(true);
		}
	};

	return <>
		{shown && <div
			className={isHunt ? `${styles.minimap} ${styles.hunt}` : isLed ? `${styles.minimap} ${styles.led}` : styles.minimap}
			role='button'
			data-stat={isHunt ? 'minimap' : 'map-big'}
			data-minimap=''
			aria-label={isHunt ? '全島地圖' : '打開大地圖'}
			title={isHunt ? '全島地圖（M）' : '大地圖（,）'}
			onClick={isHunt ? (): void => getRadar()?.open() : openBig}
		>
			<canvas ref={canvas} width={Size} height={Size}/>
			{!isHunt && place && <span className={styles.place}>{place}</span>}
		</div>}
		{/* on a phone there is no key for it (shown by Minimap.scss) */}
		{!isHunt && <button
			className={styles.toggle}
			data-stat='minimap'
			data-map-toggle=''
			aria-label={shown ? '收起小地圖' : '小地圖'}
			aria-pressed={shown}
			onClick={(): void => setAsked(!shown)}
		><IoMapOutline size={22}/></button>}
		{isBig && <BigMap place={place} onClose={closeBig}/>}
	</>;
};

export default React.memo(Minimap);
