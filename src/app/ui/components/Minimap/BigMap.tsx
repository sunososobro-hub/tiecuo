// Looked around in with partmoor's `mapview`; the ground is of the same tiles as the small map
import React, {useContext, useEffect, useRef, useState} from "react";
import {createMapView, MapView} from "../../../../../partmoor/mapview/mapview.js";
import {ActionsContext} from "~/app/ui/UI";
import {covers} from "~/app/framePace";
import gameHud from "~/app/gameHud";
import session from "~/app/duel/session";
import {getGuide} from "~/lib/game/mapGuide";
import type {Facility} from "~/lib/game/mapGuide";
import {getOwnSpot, getTrack} from "~/lib/game/whereabouts";
import MathUtils from "~/lib/math/MathUtils";
import GoogleMapLink from "./GoogleMapLink";
import GuidePanel from "./GuidePanel";
import {drawGuide, drawWay, findTapped} from "./guideMarks";
import MapTiles, {drawMark, drawMe, drawTrack, OwnMark, toTile} from "./mapTiles";
import styles from './BigMap.scss';

/** Tiles along the longer side of the screen: at first, and at the most and the fewest. One is about 550 m */
const AtFirst = 5;
const Most = 9;
const Fewest = 0.6;
/** Houses are only drawn when a tile is at least this many pixels */
const HousesFrom = 170;
/** With a guide: drawn again so often, ms; and pixels from the edge that the whole way is shown with */
const LiveEvery = 250;
const FitRoom = 90;

/** The map of some kilometres around, north up (#1401). The game stands still under it, unless it leads somewhere (#1148) */
const BigMap: React.FC<{place: string; onClose: () => void}> = ({place, onClose}) => {
	const actions = useContext(ActionsContext);
	const canvas = useRef<HTMLCanvasElement>(null);
	const [chosen, setChosen] = useState<Facility>(null);
	const controls = useRef<{zoom: (times: number) => void; home: () => void}>(null);

	useEffect(() => {
		const me = {};
		// with other players the world goes on without you
		const isPausing = !session.round && !gameHud.isPaused && !getGuide();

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
		const start = actions.getStreetViewpoint();
		const at = (): {x: number; y: number} => {
			const {lat, lon} = actions.getStreetViewpoint() ?? start;
			const {x, y} = MathUtils.degrees2meters(lat, lon);

			return toTile({x, z: y});
		};
		const metres = 40075016.68 / 2 ** 16 * Math.cos(MathUtils.toRad(start.lat));

		const draw = (context: CanvasRenderingContext2D, view: MapView): void => {
			const {width, height} = view;
			const pixel = metres / view.size;
			const guide = getGuide();

			context.fillStyle = '#2b2f2a';
			context.fillRect(0, 0, width, height);
			context.save();
			view.over(context);
			tiles.draw(context, view, width / 2 / view.size, height / 2 / view.size, metres, 1.5 * pixel, view.size >= HousesFrom);
			drawTrack(context, getTrack(), 4 / view.size);

			if (guide) {
				drawWay(context, guide, 6 / view.size);
			}

			context.restore();

			const spot = (one: {x: number; z: number}): [number, number] => {
				const to = toTile(one);

				return view.place(to.x, to.y);
			};
			const own = getOwnSpot();

			if (guide) {
				drawGuide(context, guide, view, spot);
			} else if (own) {
				drawMark(context, ...spot(own), ...OwnMark);
			}

			const me = at();

			context.save();
			context.translate(...view.place(me.x, me.y));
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
		const tiles = new MapTiles(() => view.ask());
		const view = createMapView(element, {
			...at(), size: Math.max(element.clientWidth, element.clientHeight, 1) / AtFirst,
			least: long => long / Most, most: long => long / Fewest, draw,
			tap: ({px, py}) => {
				const guide = getGuide();

				if (guide) {
					setChosen(findTapped(guide, view, px, py));
				}
			}
		});
		// with a guide the game goes on under it: one moves, and so does what is on the map
		const timer = window.setInterval(() => getGuide() && view.ask(), LiveEvery);
		const guide = getGuide();

		if (guide?.target) {
			// all of the way, as far as the map goes
			view.fit([at(), toTile(guide.target), ...(guide.way ?? []).map(([x, z]) => toTile({x, z}))], FitRoom);
		}

		controls.current = {zoom: view.zoom, home: (): void => {
			const me = at();

			view.go(me.x, me.y);
		}};

		return () => {
			window.clearInterval(timer);
			view.stop();
		};
	}, []);

	return <div className={styles.big} role='dialog' aria-label='地圖' data-big-map=''>
		<canvas ref={canvas}/>
		<div className={styles.place}>{place}</div>
		<GuidePanel chosen={chosen} onChoose={setChosen}/>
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
