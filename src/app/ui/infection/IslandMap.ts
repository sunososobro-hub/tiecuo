// The big map of 綠島 while playing the first of the dead (#768): where people are still alive, and the way the dead have gone.
// 自己寫 island map：Minimap 只畫身邊 180 公尺
import {Infection} from "../../../lib/game/infection";
import {Island, IslandState} from "../../../lib/game/island";
import MathUtils from "~/lib/math/MathUtils";

/** Canvas pixels for a square of `Island.land` */
const Dot = 4;
const Step = 40;

const Style = `
.infect-island{position:fixed;z-index:44;inset:0;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;align-content:center;gap:12px;
box-sizing:border-box;padding:max(10px,env(safe-area-inset-top,0px)) 10px max(10px,env(safe-area-inset-bottom,0px));background:rgba(9,20,28,.94);color:#f3ead8;font:600 15px/1.6 system-ui,sans-serif;touch-action:manipulation}
.infect-island canvas{max-width:min(92vw,620px);max-height:92vh;max-height:92dvh;object-fit:contain}
.infect-island div{display:flex;flex-direction:column;align-items:center;gap:10px}
.infect-island i{display:inline-block;width:12px;height:12px;margin-right:6px}
.infect-island button{min-height:48px;min-width:150px;border-radius:12px;border:2px solid #f3ead8;background:transparent;color:#f3ead8;font:700 16px system-ui,sans-serif}
.infect-island[hidden]{display:none}
`;

export default class IslandMap {
	private root: HTMLElement = null;
	private canvas: HTMLCanvasElement = null;
	private left: HTMLElement = null;
	private readonly ground: HTMLCanvasElement = document.createElement('canvas');
	private again: HTMLButtonElement = null;

	public constructor(private readonly onRestart: () => void) {
		window.addEventListener('keydown', e => {
			if (e.code === 'KeyM' && !e.repeat && document.documentElement.classList.contains('is-infect')) {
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
		const side = document.createElement('div');
		this.left = document.createElement('b');
		const legend = document.createElement('span');
		legend.innerHTML = '<i style="background:#5ee07a"></i>活人　<i style="background:#ff4b3a"></i>殭屍　<i style="background:#ffd23a"></i>你';
		const close = document.createElement('button');
		close.textContent = '回遊戲';
		close.addEventListener('click', () => this.close());
		this.again = document.createElement('button');
		// a second tap says yes
		this.again.addEventListener('click', () => {
			if (this.again.textContent === '重新開始') {
				this.again.textContent = '確定不要這一局？';
			} else {
				this.onRestart();
			}
		});
		side.append(this.left, legend, close, this.again);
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
		document.exitPointerLock?.();
	}

	public close(): void {
		if (this.root) {
			this.root.hidden = true;
		}
	}

	/** Canvas place of a latitude and longitude */
	private spot(lat: number, lon: number): [number, number] {
		return [
			(lon - Island.west) / (Island.east - Island.west) * this.canvas.width,
			(Island.north - lat) / (Island.north - Island.south) * this.canvas.height
		];
	}

	public draw(island: IslandState, game: Infection, me: {x: number; z: number}, left: number): void {
		if (!this.root || this.root.hidden) {
			return;
		}

		const draw = this.canvas.getContext('2d');
		const size = Island.cell / Step * Dot;
		draw.clearRect(0, 0, this.canvas.width, this.canvas.height);
		draw.drawImage(this.ground, 0, 0);

		Island.cells.forEach(([c, r], i) => {
			const [live, dead] = [island.live[i], island.dead[i]];
			const [x, y] = [(c + 0.5) * size, (r + 0.5) * size];

			if (dead > 0) {
				draw.fillStyle = `rgba(255,75,58,${Math.min(0.75, 0.25 + dead / 60)})`;
				draw.fillRect(c * size, r * size, size, size);
			}

			if (live > 0) {
				draw.fillStyle = '#5ee07a';
				draw.beginPath();
				draw.arc(x, y, Math.min(size / 2, 3 + Math.sqrt(live)), 0, Math.PI * 2);
				draw.fill();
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

		const text = `剩 ${left.toLocaleString('en-US')} 人`;

		if (this.left.textContent !== text) {
			this.left.textContent = text;
		}
	}
}
