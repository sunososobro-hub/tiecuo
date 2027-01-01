// The big map of 綠島 while playing the first of the dead (#768): where people are still alive, and the way the dead have gone.
// 自己寫 island map：Minimap 只畫身邊 180 公尺
import {Island} from "../../../lib/game/island";
import {placeOfTap, shareOfTap} from "../../../lib/game/airDrop";
import MathUtils from "~/lib/math/MathUtils";
import {covers} from "~/app/framePace";
import {pressed} from '~/app/playStats';

/** Canvas pixels for a square of `Island.land` */
const Dot = 4;
const Step = 40;

const Style = `
.infect-island{position:fixed;z-index:44;inset:0;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;align-content:center;gap:12px;
box-sizing:border-box;padding:max(10px,env(safe-area-inset-top,0px)) 10px max(10px,env(safe-area-inset-bottom,0px));background:rgba(9,20,28,.94);color:#f3ead8;font:600 15px/1.6 system-ui,sans-serif;touch-action:manipulation}
.infect-island canvas{max-width:min(92vw,620px);max-height:92vh;max-height:92dvh;object-fit:contain;cursor:crosshair;-webkit-tap-highlight-color:transparent}
.infect-island div{display:flex;flex-direction:column;align-items:center;gap:10px}
.infect-island i{display:inline-block;box-sizing:border-box;width:13px;height:13px;margin-right:6px;border-radius:50%}
.infect-island button{min-height:48px;min-width:150px;border-radius:var(--ui-radius,10px);border:1px solid var(--ui-line,#fff5);background:var(--ui-panel,#1e2024);color:#fff;font:700 16px system-ui,sans-serif}
.infect-island[hidden]{display:none}
`;

export default class IslandMap {
	private root: HTMLElement = null;
	private canvas: HTMLCanvasElement = null;
	private living: HTMLElement = null;
	private kin: HTMLElement = null;
	private readonly ground: HTMLCanvasElement = document.createElement('canvas');
	private again: HTMLButtonElement = null;

	public constructor(private readonly onRestart: () => void, private readonly onDrop: (lat: number, lon: number) => void) {
		window.addEventListener('keydown', e => {
			if (e.code === 'KeyM' && !e.repeat && document.documentElement.classList.contains('is-infect')) {
				pressed('minimap');
				this.toggle();
			}
		});
	}

	private build(): void {
		const style = document.createElement('style');
		style.textContent = Style;
		document.head.append(style);

		this.root = document.createElement('div');
		this.root.className = 'infect-island';
		this.root.setAttribute('role', 'dialog');
		this.canvas = document.createElement('canvas');
		this.canvas.width = this.ground.width = Island.land[0].length * Dot;
		this.canvas.height = this.ground.height = Island.land.length * Dot;
		// a tap on the island drops the player there from the air (#904)
		this.canvas.addEventListener('click', e => {
			const share = shareOfTap(e.clientX, e.clientY, this.canvas.getBoundingClientRect(), this.canvas.width, this.canvas.height);
			const place = placeOfTap(...share);

			if (place) {
				this.close();
				this.onDrop(place.lat, place.lon);
			}
		});
		const side = document.createElement('div');
		const legend = document.createElement('span');
		legend.innerHTML = '點地圖空降<br><i style="background:#5ee07a"></i>活人 <b></b>　<i style="background:#ff4b3a;border:2px solid #000;outline:1px solid #f3ead8"></i>同伴 <b></b>　<i style="background:#ffd23a"></i>你';
		[this.living, this.kin] = Array.from(legend.querySelectorAll('b'));
		const close = document.createElement('button');
		close.textContent = '回遊戲';
		close.dataset.stat = 'island-close';
		close.addEventListener('click', () => this.close());
		this.again = document.createElement('button');
		this.again.dataset.stat = 'island-restart';
		// a second tap says yes
		this.again.addEventListener('click', () => {
			if (this.again.textContent === '重新開始') {
				this.again.textContent = '確定不要這一局？';
			} else {
				this.onRestart();
			}
		});
		side.append(legend, close, this.again);
		this.root.append(this.canvas, side);
		document.body.append(this.root);

		const draw = this.ground.getContext('2d');
		Island.land.forEach((row, r) => [...row].forEach((square, c) => {
			if (square !== ' ') {
				draw.fillStyle = square === '#' ? '#8d8a7d' : '#46563f';
				draw.fillRect(c * Dot, r * Dot, Dot, Dot);
			}
		}));
	}

	public toggle(): void {
		if (this.root && !this.root.hidden) {
			this.close();

			return;
		}

		if (!this.root) {
			this.build();
		}

		this.again.textContent = '重新開始';
		this.root.hidden = false;
		covers.set(this, 'all');
		document.exitPointerLock?.();
	}

	public get isOpen(): boolean {
		return Boolean(this.root) && !this.root.hidden;
	}

	public close(): void {
		if (this.root) {
			this.root.hidden = true;
			covers.set(this, null);
		}
	}

	/** Canvas place of a latitude and longitude */
	private spot(lat: number, lon: number): [number, number] {
		return [
			(lon - Island.west) / (Island.east - Island.west) * this.canvas.width,
			(Island.north - lat) / (Island.north - Island.south) * this.canvas.height
		];
	}

	private dot(x: number, y: number, radius: number, color: string, isDead: boolean): void {
		const draw = this.canvas.getContext('2d');
		draw.fillStyle = color;
		draw.beginPath();
		draw.arc(x, y, radius, 0, Math.PI * 2);
		draw.fill();

		// the dead are ringed in dark, for eyes that cannot tell red from green
		if (isDead) {
			draw.strokeStyle = '#000';
			draw.lineWidth = 2.5;
			draw.stroke();
		}
	}

	/** `cells`: the living and the dead of each, `count`: of all of them */
	public draw(cells: {live: number[]; dead: number[]}, me: {x: number; z: number}, count: {live: number; dead: number}): void {
		if (!this.isOpen) {
			return;
		}

		const draw = this.canvas.getContext('2d');
		const size = Island.cell / Step * Dot;
		draw.clearRect(0, 0, this.canvas.width, this.canvas.height);
		draw.drawImage(this.ground, 0, 0);

		Island.cells.forEach(([c, r], i) => {
			const [live, dead] = [cells.live[i], cells.dead[i]];
			const [x, y] = [(c + 0.5) * size, (r + 0.5) * size];
			// with both in one cell they stand side by side and stay small
			const isShared = live > 0 && dead > 0;
			const shift = isShared ? size / 4 : 0;
			const radius = (n: number): number => Math.min(isShared ? size / 4 : size / 2, 3 + Math.sqrt(n));

			if (live > 0) {
				this.dot(x - shift, y, radius(live), '#5ee07a', false);
			}

			if (dead > 0) {
				this.dot(x + shift, y, radius(dead), '#ff4b3a', true);
			}
		});

		const {lat, lon} = MathUtils.meters2degrees(me.x, me.z);
		draw.fillStyle = '#ffd23a';
		draw.strokeStyle = '#000';
		draw.lineWidth = 3;
		draw.beginPath();
		draw.arc(...this.spot(lat, lon), 9, 0, Math.PI * 2);
		draw.stroke();
		draw.fill();

		for (const [to, n] of [[this.living, count.live], [this.kin, count.dead]] as const) {
			const text = n.toLocaleString('en-US');

			if (to.textContent !== text) {
				to.textContent = text;
			}
		}
	}
}
