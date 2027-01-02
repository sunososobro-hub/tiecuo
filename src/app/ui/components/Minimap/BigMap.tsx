// 自己寫 大地圖：partmoor 沒有地圖零件（外框見 partmoor#97），底圖用小地圖的同一份圖磚
import React, {useContext, useEffect, useRef, useState} from "react";
import {ActionsContext} from "~/app/ui/UI";
import {covers} from "~/app/framePace";
import gameHud from "~/app/gameHud";
import session from "~/app/duel/session";
import {getOwnSpot, getTrack} from "~/lib/game/whereabouts";
import MathUtils from "~/lib/math/MathUtils";
import GoogleMapLink from "./GoogleMapLink";
import {getRunMap, getRunPicker, Plan} from "~/lib/game/runMap";
import {toWay} from "~/lib/game/run";
import MapTiles, {drawMark, drawMe, drawTrack, drawWay, FinishMark, fromTile, OwnMark, StartMark, toTile} from "./mapTiles";
import styles from './BigMap.scss';

/** Tiles along the longer side of the screen: at first, and at the most and the fewest. One is about 550 m */
const AtFirst = 5;
const Most = 9;
const Fewest = 0.6;
/** Houses are only drawn when a tile is at least this many pixels */
const HousesFrom = 170;
/** A finger that moved less than this many pixels was a tap */
const TapWithin = 8;

interface Spot {x: number; y: number}

const toLatLon = (spot: Spot): {lat: number; lon: number} => {
	const {x, z} = fromTile(spot);

	return MathUtils.meters2degrees(x, z);
};

/** The map of some kilometres around, north up (#1401). The game stands still under it */
const BigMap: React.FC<{place: string; onClose: () => void}> = ({place, onClose}) => {
	const actions = useContext(ActionsContext);
	const canvas = useRef<HTMLCanvasElement>(null);
	// choosing where a run begins and ends (#1442)
	const [picker] = useState(getRunPicker);
	const [plan, setPlan] = useState<Plan | 'asking' | 'from' | 'to'>('from');
	const picked = useRef<{ends: Spot[]; way: [number, number][] | null; redraw: () => void}>({ends: [], way: null, redraw: () => {}});
	const pick = useRef<(spot: Spot) => void>(null);

	pick.current = async (spot): Promise<void> => {
		const {current} = picked;

		if (!picker || plan === 'asking') {
			return;
		}

		current.way = null;
		current.ends = current.ends.length === 1 ? [current.ends[0], spot] : [spot];
		current.redraw();

		if (current.ends.length === 1) {
			setPlan('to');
			return;
		}

		setPlan('asking');
		const found = await picker.plan(toLatLon(current.ends[0]), toLatLon(current.ends[1]));

		current.way = 'points' in found ? found.points : null;
		current.redraw();
		setPlan(found);
	};

	const controls = useRef<{zoom: (times: number) => void; home: () => void}>(null);

	useEffect(() => {
		const me = {};
		// with other players the world goes on without you
		const isPausing = !session.round && !gameHud.isPaused;

		covers.set(me, 'all');
		document.exitPointerLock?.();

		if (isPausing) {
			gameHud.isPaused = true;
		}

		return () => {
			covers.set(me, null);

			if (isPausing) {
				gameHud.isPaused = false;
			}
		};
	}, []);

	useEffect(() => {
		const keys = (e: KeyboardEvent): void => {
			if (e.code === 'Escape') {
				onClose();
			}
		};

		window.addEventListener('keydown', keys);

		return () => window.removeEventListener('keydown', keys);
	}, [onClose]);

	useEffect(() => {
		const element = canvas.current;
		const context = element.getContext('2d');
		const start = actions.getStreetViewpoint();
		const at = (): {x: number; y: number} => {
			const {lat, lon} = actions.getStreetViewpoint() ?? start;
			const {x, y} = MathUtils.degrees2meters(lat, lon);

			return toTile({x, z: y});
		};
		const long = (): number => Math.max(element.clientWidth, element.clientHeight, 1);
		const view = {...at(), size: long() / AtFirst};
		let frame = 0;

		const draw = (): void => {
			frame = 0;

			const ratio = Math.min(2, window.devicePixelRatio || 1);
			const [width, height] = [element.clientWidth, element.clientHeight];

			if (element.width !== Math.round(width * ratio) || element.height !== Math.round(height * ratio)) {
				element.width = Math.round(width * ratio);
				element.height = Math.round(height * ratio);
			}

			const metres = 40075016.68 / 2 ** 16 * Math.cos(MathUtils.toRad(start.lat));
			const pixel = metres / view.size;

			context.setTransform(ratio, 0, 0, ratio, 0, 0);
			context.fillStyle = '#2b2f2a';
			context.fillRect(0, 0, width, height);
			context.save();
			context.translate(width / 2, height / 2);
			context.scale(view.size, view.size);
			context.translate(-view.x, -view.y);
			tiles.draw(context, view, width / 2 / view.size, height / 2 / view.size, metres, 1.5 * pixel, view.size >= HousesFrom);
			const way = picker ? picked.current.way : getRunMap()?.points;

			if (way) {
				drawWay(context, way, 7 / view.size);
			} else if (!picker) {
				drawTrack(context, getTrack(), 4 / view.size);
			}

			context.restore();

			const spot = (one: {x: number; y: number}): [number, number] => (
				[(one.x - view.x) * view.size + width / 2, (one.y - view.y) * view.size + height / 2]
			);
			const own = getOwnSpot();

			if (own) {
				drawMark(context, ...spot(toTile(own)), ...OwnMark);
			}

			const ends = picker ? picked.current.ends : way ? [way[0], way[way.length - 1]].map(([x, z]) => toTile({x, z})) : [];

			ends.forEach((end, i) => drawMark(context, ...spot(end), ...(i === 0 ? StartMark : FinishMark)));

			context.save();
			context.translate(...spot(at()));
			context.rotate(MathUtils.toRad((actions.getStreetViewpoint() ?? start).heading));
			context.scale(0.8, 0.8);
			drawMe(context);
			context.restore();

			// how long a kilometre is, or less of it
			const long = [5000, 2000, 1000, 500, 200, 100, 50, 20].find(one => one / pixel < width * 0.3) ?? 20;
			const [left, bottom] = [20, height - 20];

			// readable over the streets of a town
			context.fillStyle = 'rgba(20, 20, 22, 0.8)';
			context.fillRect(left - 8, bottom - 26, Math.max(long / pixel, 66) + 16, 34);
			context.fillStyle = context.strokeStyle = '#f3ead8';
			context.lineWidth = 3;
			context.beginPath();
			context.moveTo(left, bottom - 6);
			context.lineTo(left, bottom);
			context.lineTo(left + long / pixel, bottom);
			context.lineTo(left + long / pixel, bottom - 6);
			context.stroke();
			context.font = '600 13px system-ui, sans-serif';
			context.textAlign = 'left';
			context.textBaseline = 'alphabetic';
			context.fillText(long < 1000 ? `${long} 公尺` : `${long / 1000} 公里`, left + 6, bottom - 8);
		};
		const ask = (): void => {
			frame = frame || requestAnimationFrame(draw);
		};
		const tiles = new MapTiles(ask);
		picked.current.redraw = ask;
		/** The place under (x, y) of the screen stays under it */
		const zoom = (times: number, x: number = element.clientWidth / 2, y: number = element.clientHeight / 2): void => {
			const size = Math.max(long() / Most, Math.min(long() / Fewest, view.size * times));
			const [dx, dy] = [x - element.clientWidth / 2, y - element.clientHeight / 2];

			view.x += dx / view.size - dx / size;
			view.y += dy / view.size - dy / size;
			view.size = size;
			ask();
		};

		controls.current = {zoom, home: (): void => {
			Object.assign(view, at());
			ask();
		}};

		const fingers = new Map<number, {x: number; y: number}>();
		let tap: {x: number; y: number} | null = null;
		const down = (e: PointerEvent): void => {
			element.setPointerCapture?.(e.pointerId);
			tap = fingers.size === 0 ? {x: e.clientX, y: e.clientY} : null;
			fingers.set(e.pointerId, {x: e.clientX, y: e.clientY});
		};
		const move = (e: PointerEvent): void => {
			const last = fingers.get(e.pointerId);

			if (!last) {
				return;
			}

			const box = element.getBoundingClientRect();
			const now = {x: e.clientX, y: e.clientY};
			const other = Array.from(fingers).find(([id]) => id !== e.pointerId)?.[1];

			fingers.set(e.pointerId, now);
			// two fingers each bring half of the way
			view.x -= (now.x - last.x) / view.size / fingers.size;
			view.y -= (now.y - last.y) / view.size / fingers.size;

			if (other) {
				const before = Math.hypot(last.x - other.x, last.y - other.y);
				const after = Math.hypot(now.x - other.x, now.y - other.y);

				if (before > 10 && after > 10) {
					zoom(after / before, (now.x + other.x) / 2 - box.left, (now.y + other.y) / 2 - box.top);
				}
			}

			ask();
		};
		const up = (e: PointerEvent): void => {
			fingers.delete(e.pointerId);

			if (tap && e.type === 'pointerup' && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < TapWithin) {
				const box = element.getBoundingClientRect();

				pick.current({
					x: view.x + (e.clientX - box.left - element.clientWidth / 2) / view.size,
					y: view.y + (e.clientY - box.top - element.clientHeight / 2) / view.size
				});
			}

			tap = null;
		};
		const wheel = (e: WheelEvent): void => {
			const box = element.getBoundingClientRect();

			e.preventDefault();
			zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - box.left, e.clientY - box.top);
		};

		element.addEventListener('pointerdown', down);
		element.addEventListener('pointermove', move);
		element.addEventListener('pointerup', up);
		element.addEventListener('pointercancel', up);
		element.addEventListener('wheel', wheel, {passive: false});
		window.addEventListener('resize', ask);
		ask();

		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener('resize', ask);
		};
	}, []);

	return <div className={styles.big} role='dialog' aria-label='地圖' data-big-map=''>
		<canvas ref={canvas}/>
		{!picker && <div className={styles.place}>{place}</div>}
		{picker && <div className={styles.pick} data-run-pick='' role='status'>
			<span>{plan === 'from' ? '點一下起點' : plan === 'to' ? '再點一下終點' : plan === 'asking' ? '找路線…' :
				'problem' in plan ? `${plan.problem}。重新點起點` : `全長 ${toWay(plan.metres)}。不滿意就重新點起點`}</span>
			{typeof plan === 'object' && 'metres' in plan && <button onClick={picker.start}>起跑</button>}
		</div>}
		<div className={styles.tools}>
			<button data-stat='map-close' onClick={onClose}>回遊戲</button>
			<button data-stat='map-zoom' aria-label='放大' onClick={(): void => controls.current.zoom(1.5)}>＋</button>
			<button data-stat='map-zoom' aria-label='縮小' onClick={(): void => controls.current.zoom(1 / 1.5)}>－</button>
			<button data-stat='map-home' onClick={(): void => controls.current.home()}>回到我</button>
		</div>
		<div className={styles.foot}>
			<GoogleMapLink/>
			<small>© <a href='https://www.openstreetmap.org/copyright' target='_blank' rel='noopener noreferrer'>OpenStreetMap</a></small>
		</div>
	</div>;
};

export default BigMap;
