// The map of Taiwan one points at in 「猜地點」 (#1100): drawn from the town borders, dragged and zoomed by mouse or fingers.
// 自己寫 map picker：partmoor 沒有可點的向量地圖；不接外部圖磚

import type {LatLon} from "../../../lib/game/guess";
import type {Area} from "../../../lib/game/taiwanMap";

/** Degrees of longitude are shorter than those of latitude by so much, in Taiwan */
const Squeeze = Math.cos(23.7 * Math.PI / 180);
/** A press that moves no further than this, pixels, puts the pin */
const TapSlop = 8;
/** [west, south, east, north] */
export const Views: Record<string, [number, number, number, number]> = {
	'本島': [119.2, 21.85, 122.05, 25.35],
	'金門': [118.18, 24.37, 118.5, 24.55],
	'馬祖': [119.85, 25.93, 120.55, 26.4]
};

export default class GuessMap {
	public readonly canvas = document.createElement('canvas');
	/** Where one points; null before */
	public pin: LatLon = null;
	/** Shown once the guess is in */
	public answer: LatLon = null;
	public onPin: (pin: LatLon) => void = null;
	private areas: readonly Area[] = [];
	/** The middle of the canvas, in squeezed degrees, and pixels for one degree of latitude */
	private x = 121 * Squeeze;
	private y = 23.6;
	private scale = 100;
	private readonly fingers: Map<number, {x: number; y: number}> = new Map();
	private moved = 0;
	/** Pixels at the top that buttons lie over */
	public inset = 0;
	/** Asked for before the canvas had a size */
	private wanted: [number, number, number, number] = Views['本島'];

	public constructor() {
		this.canvas.addEventListener('pointerdown', e => {
			this.canvas.setPointerCapture(e.pointerId);
			this.moved = this.fingers.size > 0 ? TapSlop + 1 : 0;
			this.fingers.set(e.pointerId, {x: e.clientX, y: e.clientY});
		});
		this.canvas.addEventListener('pointermove', e => this.move(e));
		this.canvas.addEventListener('pointerup', e => this.up(e));
		this.canvas.addEventListener('pointercancel', e => this.fingers.delete(e.pointerId));
		this.canvas.addEventListener('wheel', e => {
			e.preventDefault();
			const {left, top} = this.canvas.getBoundingClientRect();
			this.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - left, e.clientY - top);
		}, {passive: false});
		new ResizeObserver(() => this.resize()).observe(this.canvas);
	}

	public setAreas(areas: readonly Area[]): void {
		this.areas = areas;
		this.draw();
	}

	/** Brings [west, south, east, north] into the picture */
	public show(box: [number, number, number, number]): void {
		const {clientWidth: width, clientHeight: height} = this.canvas;

		if (!width || !height) {
			this.wanted = box;
			return;
		}

		this.wanted = null;
		const [west, south, east, north] = box;
		this.x = (west + east) / 2 * Squeeze;
		// a pin stands above its point
		const top = this.inset + 28;
		this.scale = Math.min(width / ((east - west) * Squeeze), Math.max(40, height - top) / (north - south)) * 0.92;
		this.y = (south + north) / 2 + top / 2 / this.scale;
		this.draw();
	}

	/** Both the pin and the answer */
	public showBoth(): void {
		const points = [this.pin, this.answer].filter(Boolean);
		const lats = points.map(p => p.lat);
		const lons = points.map(p => p.lon);
		const room = Math.max(0.03, (Math.max(...lats) - Math.min(...lats)) * 0.3, (Math.max(...lons) - Math.min(...lons)) * 0.3);

		this.show([Math.min(...lons) - room, Math.min(...lats) - room, Math.max(...lons) + room, Math.max(...lats) + room]);
	}

	public zoom(by: number, px: number = this.canvas.clientWidth / 2, py: number = this.canvas.clientHeight / 2): void {
		const before = this.at(px, py);
		this.scale = Math.max(40, Math.min(40000, this.scale * by));
		const after = this.at(px, py);
		this.x += (before.lon - after.lon) * Squeeze;
		this.y += before.lat - after.lat;
		this.draw();
	}

	private at(px: number, py: number): LatLon {
		return {
			lat: this.y - (py - this.canvas.clientHeight / 2) / this.scale,
			lon: (this.x + (px - this.canvas.clientWidth / 2) / this.scale) / Squeeze
		};
	}

	private px(lon: number, lat: number): [number, number] {
		return [
			(lon * Squeeze - this.x) * this.scale + this.canvas.clientWidth / 2,
			(this.y - lat) * this.scale + this.canvas.clientHeight / 2
		];
	}

	private move(e: PointerEvent): void {
		const last = this.fingers.get(e.pointerId);

		if (!last) {
			return;
		}

		const here = {x: e.clientX, y: e.clientY};
		const other = [...this.fingers.entries()].find(([id]) => id !== e.pointerId)?.[1];
		this.moved += Math.hypot(here.x - last.x, here.y - last.y);
		this.fingers.set(e.pointerId, here);

		if (other) {
			const {left, top} = this.canvas.getBoundingClientRect();
			const apart = (a: {x: number; y: number}): number => Math.hypot(a.x - other.x, a.y - other.y);

			this.x -= (here.x - last.x) / 2 / this.scale;
			this.y += (here.y - last.y) / 2 / this.scale;
			this.zoom(apart(here) / Math.max(1, apart(last)), (here.x + other.x) / 2 - left, (here.y + other.y) / 2 - top);
		} else if (this.moved > TapSlop) {
			this.x -= (here.x - last.x) / this.scale;
			this.y += (here.y - last.y) / this.scale;
			this.draw();
		}
	}

	private up(e: PointerEvent): void {
		if (!this.fingers.delete(e.pointerId) || this.fingers.size > 0 || this.moved > TapSlop || this.answer) {
			return;
		}

		const {left, top} = this.canvas.getBoundingClientRect();
		this.pin = this.at(e.clientX - left, e.clientY - top);
		this.draw();
		this.onPin?.(this.pin);
	}

	private resize(): void {
		const ratio = Math.min(2, window.devicePixelRatio || 1);
		this.canvas.width = this.canvas.clientWidth * ratio;
		this.canvas.height = this.canvas.clientHeight * ratio;

		if (this.wanted) {
			this.show(this.wanted);
		} else if (this.answer) {
			this.showBoth();
		} else {
			this.draw();
		}
	}

	public draw(): void {
		const context = this.canvas.getContext('2d');
		const {clientWidth: width, clientHeight: height} = this.canvas;

		if (!context || !width) {
			return;
		}

		context.setTransform(this.canvas.width / width, 0, 0, this.canvas.height / height, 0, 0);
		context.fillStyle = '#1d3442';
		context.fillRect(0, 0, width, height);
		context.fillStyle = '#c9c3a8';
		context.strokeStyle = '#8b8770';
		context.lineWidth = 0.6;
		const middles: Map<string, [number, number, number]> = new Map();
		const isNear = this.scale > 700;

		for (const {county, town, rings, box: [west, south, east, north]} of this.areas) {
			const [left, bottom] = this.px(west, south);
			const [right, top] = this.px(east, north);

			if (right < 0 || left > width || bottom < 0 || top > height) {
				continue;
			}

			context.beginPath();

			for (const ring of rings) {
				ring.forEach(([lon, lat], i) => context[i ? 'lineTo' : 'moveTo'](...this.px(lon, lat)));
				context.closePath();
			}

			context.fill('evenodd');
			context.stroke();
			const name = isNear ? town : county;
			const sum = middles.get(name) ?? [0, 0, 0];
			middles.set(name, [sum[0] + (left + right) / 2, sum[1] + (top + bottom) / 2, sum[2] + 1]);
		}

		context.font = '12px sans-serif';
		context.textAlign = 'center';
		context.textBaseline = 'middle';
		context.lineWidth = 3;
		context.strokeStyle = '#ddd8c2';
		context.fillStyle = '#3c382a';
		const written: {x: number; y: number; half: number}[] = [];

		// a name that would lie on another one is left out; zooming in brings it
		for (const [name, [sumX, sumY, count]] of middles) {
			const [x, y, half] = [sumX / count, sumY / count, context.measureText(name).width / 2];

			if (written.every(other => Math.abs(other.y - y) > 13 || Math.abs(other.x - x) > other.half + half + 2)) {
				written.push({x, y, half});
				context.strokeText(name, x, y);
				context.fillText(name, x, y);
			}
		}

		context.textBaseline = 'alphabetic';

		if (this.pin && this.answer) {
			context.beginPath();
			context.moveTo(...this.px(this.pin.lon, this.pin.lat));
			context.lineTo(...this.px(this.answer.lon, this.answer.lat));
			context.strokeStyle = '#1a1a1a';
			context.lineWidth = 2;
			context.setLineDash([6, 4]);
			context.stroke();
			context.setLineDash([]);
		}

		this.drawPin(context, this.pin, '#d8412f');
		this.drawPin(context, this.answer, '#1f8f4e');
	}

	private drawPin(context: CanvasRenderingContext2D, point: LatLon, color: string): void {
		if (!point) {
			return;
		}

		const [x, y] = this.px(point.lon, point.lat);
		context.beginPath();
		context.moveTo(x, y);
		context.arc(x, y - 18, 9, Math.PI * 0.75, Math.PI * 0.25);
		context.closePath();
		context.fillStyle = color;
		context.strokeStyle = '#fff';
		context.lineWidth = 2;
		context.fill();
		context.stroke();
	}
}
