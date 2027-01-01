// 自己寫 minimap：partmoor 倉庫這次排程沒有權限，沒有現成的網頁套件合用（so 哥 12-25 21:10 快搜）；之後搬成 partmoor 零件
import React, {useContext, useEffect, useRef, useState} from "react";
import getMapmoor from "~/lib/mapmoor";
import {ActionsContext} from "~/app/ui/UI";
import fetchVectorTile from "~/lib/tile-processing/vector/providers/fetchVectorTile";
import {VectorTile} from "~/lib/tile-processing/vector/providers/pbf/VectorTile";
import {getPlaces, Place} from "~/lib/game/survival";
import {getRadar, onRadar, Point} from "~/lib/game/radar";
import {isHudHidden} from "~/app/firstVersion";
import MathUtils from "~/lib/math/MathUtils";
import styles from './Minimap.scss';
import {pressed} from '~/app/playStats';

const Zoom = 16;
/** Metres from the centre of the map to the edge of the drawn ground */
const Range = 180;
/** Canvas pixels, shown smaller by CSS */
const Size = 320;
/** Width of the ring around the ground, kept for the four directions: place marks stay inside it */
const Ring = 38;
const GroundRadius = Size / 2 - Ring;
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

/** Shapes of one vector tile, in parts of the tile (0 to 1, east and south) */
interface Shapes {
	areas: {path: Path2D; color: string}[];
	roads: {path: Path2D; width: number}[];
}

function toShapes(tile: VectorTile.Tile): Shapes {
	const shapes: Shapes = {areas: [], roads: []};
	const trace = (path: Path2D, points: VectorTile.Point[]): void => {
		points.forEach(([x, y], i) => i === 0 ? path.moveTo(x, y) : path.lineTo(x, y));
	};

	for (const layer of tile.layers.values()) {
		for (const feature of layer.features) {
			const type = feature.tags.type;
			const path = new Path2D();

			if (feature.type === VectorTile.FeatureType.Polygon) {
				const color = type === 'building' ? '#8d8a82' : type === 'water' ? '#3f6f9a' : null;

				if (color) {
					(feature.geometry as VectorTile.Point[][]).forEach(ring => trace(path, ring));
					shapes.areas.push({path, color});
				}
			} else if (feature.type === VectorTile.FeatureType.LineString && type === 'path') {
				const kind = String(feature.tags.pathType);
				const width = /motorway|trunk|primary|secondary|tertiary/.test(kind) ? 12 : /foot|path|steps|cycle/.test(kind) ? 2 : 7;

				(feature.geometry as VectorTile.Point[][]).forEach(line => trace(path, line));
				shapes.roads.push({path, width});
			}
		}
	}

	return shapes;
}

/** Fractional tile numbers of a place, and how many metres one tile is there */
function toTile(lat: number, lon: number): {x: number; y: number; metres: number} {
	const rad = lat * Math.PI / 180;
	const count = 2 ** Zoom;

	return {
		x: (lon + 180) / 360 * count,
		y: (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * count,
		metres: 40075016.68 * Math.cos(rad) / count
	};
}

/** A round map that turns with the view: what is ahead is up. A click turns the view back to north */
const Minimap: React.FC = () => {
	const actions = useContext(ActionsContext);
	const canvas = useRef<HTMLCanvasElement>(null);
	// #380: the map is away until asked for (.); at home nobody needs it
	const [asked, setShown] = useState<boolean>(false);
	// #807: while playing the first of the dead it is always there, with everybody near on it
	const [isHunt, setHunt] = useState<boolean>(false);
	const shown = asked && !isHudHidden || isHunt;

	useEffect(() => onRadar(setHunt), []);

	useEffect(() => {
		const toggle = (e: KeyboardEvent): void => {
			const typing = e.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(e.target.tagName);
			if (e.code === 'Period' && !typing && !e.repeat && !e.ctrlKey && !e.metaKey) {
				setShown(value => !value);
				pressed('minimap');
			}
		};
		window.addEventListener('keydown', toggle);
		return () => window.removeEventListener('keydown', toggle);
	}, []);

	useEffect(() => {
		// the canvas is only there while the map is shown
		if (!shown) {
			return undefined;
		}

		const context = canvas.current.getContext('2d');
		const tiles = new Map<string, Shapes>();

		const load = async (x: number, y: number, key: string): Promise<void> => {
			tiles.set(key, null);

			try {
				const data = await fetchVectorTile(x, y, Zoom);

				if (data) {
					// coordinates in parts of a tile, so the tile size is 1
					tiles.set(key, toShapes(getMapmoor().decodeVectorTile(data, 1)));
				}
			} catch (e) {
				console.warn('No small map for tile', key, e);
				window.setTimeout(() => tiles.delete(key), 30000);
			}
		};

		const draw = (): void => {
			const view = actions.getViewpoint();

			canvas.current.style.visibility = view ? 'visible' : 'hidden';

			if (!view) {
				return;
			}

			const centre = toTile(view.lat, view.lon);
			const scale = GroundRadius / Range * centre.metres;
			const heading = view.heading * Math.PI / 180;

			context.setTransform(1, 0, 0, 1, 0, 0);
			context.clearRect(0, 0, Size, Size);
			context.save();
			context.beginPath();
			context.arc(Size / 2, Size / 2, GroundRadius, 0, Math.PI * 2);
			context.clip();
			context.translate(Size / 2, Size / 2);
			context.rotate(-heading);
			context.scale(scale, scale);
			context.translate(-centre.x, -centre.y);

			const near: {x: number; y: number; shapes: Shapes}[] = [];

			for (let x = Math.floor(centre.x) - 1; x <= Math.floor(centre.x) + 1; x++) {
				for (let y = Math.floor(centre.y) - 1; y <= Math.floor(centre.y) + 1; y++) {
					const key = `${x}/${y}`;

					if (!tiles.has(key)) {
						load(x, y, key);
					} else if (tiles.get(key)) {
						near.push({x, y, shapes: tiles.get(key)});
					}
				}
			}

			// areas of all tiles first, so a tile drawn later does not cover the roads of the one before
			for (const pass of ['areas', 'roads'] as const) {
				for (const {x, y, shapes} of near) {
					context.save();
					context.translate(x, y);

					if (pass === 'areas') {
						for (const {path, color} of shapes.areas) {
							context.fillStyle = color;
							context.fill(path);
						}
					} else {
						context.strokeStyle = '#e8e4d8';
						context.lineCap = 'round';

						for (const {path, width} of shapes.roads) {
							context.lineWidth = width / centre.metres;
							context.stroke(path);
						}
					}

					context.restore();
				}
			}

			context.restore();
			context.font = 'bold 18px system-ui, sans-serif';
			context.textAlign = 'center';
			context.textBaseline = 'middle';

			const mark = (dx: number, dy: number, text: string, color: string): void => {
				context.fillStyle = color;
				context.beginPath();
				context.arc(Size / 2 + dx, Size / 2 + dy, 14, 0, Math.PI * 2);
				context.fill();
				context.fillStyle = '#fff';
				context.fillText(text, Size / 2 + dx, Size / 2 + dy + 1);
			};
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
			for (const place of radar ? [] : getPlaces()) {
				const at = toTile(place.lat, place.lon);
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

			if (radar) {
				const place = ({x, z}: Point): [number, number] => {
					const {lat, lon} = MathUtils.meters2degrees(x, z);
					const at = toTile(lat, lon);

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
			context.fillStyle = '#ffd400';
			context.strokeStyle = '#222';
			context.lineWidth = 3;
			context.beginPath();
			context.moveTo(Size / 2, Size / 2 - 24);
			context.lineTo(Size / 2 + 14, Size / 2 + 17);
			context.lineTo(Size / 2, Size / 2 + 7);
			context.lineTo(Size / 2 - 14, Size / 2 + 17);
			context.closePath();
			context.stroke();
			context.fill();
		};

		const timer = window.setInterval(draw, 100);

		return () => window.clearInterval(timer);
	}, [shown]);

	if (!shown) {
		return null;
	}

	return <canvas
		ref={canvas}
		className={isHunt ? `${styles.minimap} ${styles.hunt}` : styles.minimap}
		width={Size}
		height={Size}
		role='button'
		data-stat='minimap'
		aria-label={isHunt ? '全島地圖' : '回正北'}
		title={isHunt ? '全島地圖（M）' : '回正北'}
		onClick={isHunt ? (): void => getRadar()?.open() : actions.lookAtNorth}
	/>;
}

export default React.memo(Minimap);
