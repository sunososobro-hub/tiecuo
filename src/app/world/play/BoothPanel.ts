import '../../../../partmoor/buttons.js';
import {BalloonGame, Balloons, getBalloonY, PachinkoGame, Pachinko, Pins} from "~/lib/scenery/booths";

// The board of a booth of the night market over the page (#1194): one finger or the mouse is enough. The rules are in lib/scenery/booths.ts
// 自己寫 夜市攤的棋盤：partmoor 沒有蓋在畫面上的小遊戲板

export type BoothName = 'balloon' | 'pachinko';
type Game = BalloonGame | PachinkoGame;

const Colors = ['#e8423a', '#f2b632', '#3a8fe8', '#4cbf6a', '#c25ae0', '#ff7fb0'];
const SlotColors = ['#d8342a', '#3a8fe8'];
const MostWide = 420;
/** Of the window, for the board: the words and the buttons want the rest */
const [WideShare, TallShare] = [0.94, 0.7];
/** The plunger: where a finger has to begin, and how far it is pulled. Units of the board */
const Plunger = {x: 0.86, from: 0.72, y: 0.93, long: 0.45, pull: 0.375};
const BurstSeconds = 0.5;
const Button = 'min-height:46px;min-width:96px;padding:0 18px;border:0;border-radius:10px;background:#a3361f;color:#fff;font:600 17px sans-serif;touch-action:manipulation;';

export interface Booth {
	name: BoothName;
	/** What comes after a round: the words under the board */
	finish(score: number): string;
	sound(name: 'shot' | 'pop' | 'pin' | 'slot'): void;
	closed(): void;
}

export default class BoothPanel {
	private readonly element = document.createElement('div');
	private readonly words = document.createElement('div');
	private readonly board = document.createElement('canvas');
	private readonly again = document.createElement('button');
	private readonly leave = document.createElement('button');
	private booth: Booth = null;
	private game: Game = null;
	private last: number = 0;
	private frame: number = 0;
	private prize: string = '';
	/** Where the finger took the plunger, and how far it is drawn, 0 to 1 */
	private pulledFrom: number | null = null;
	private power: number = 0;

	public constructor() {
		this.element.className = 'play-booth';
		this.element.style.cssText = 'position:fixed;inset:0;z-index:48;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;' +
			'background:rgba(10,6,4,.8);touch-action:none;user-select:none;-webkit-user-select:none;';
		this.words.style.cssText = 'min-height:24px;padding:0 12px;text-align:center;color:#f6e7c8;font:600 16px/1.4 sans-serif;';
		this.board.style.cssText = 'border-radius:10px;touch-action:none;';
		this.again.textContent = '再玩一次';
		this.leave.textContent = '離開';

		const row = document.createElement('div');

		row.style.cssText = 'display:flex;gap:12px;';
		row.append(this.again, this.leave);
		[this.again, this.leave].forEach(button => button.style.cssText = Button);
		this.element.append(this.words, this.board, row);
		document.body.append(this.element);
		Partmoor.press(this.again, {up: ({cancelled}) => !cancelled && this.start()});
		Partmoor.press(this.leave, {up: ({cancelled}) => !cancelled && this.close()});
		// nobody walks or looks around under it
		['touchstart', 'touchmove', 'mousedown', 'mousemove', 'click'].forEach(name => this.element.addEventListener(name, e => e.stopPropagation(), {passive: true}));
		this.board.addEventListener('pointerdown', e => this.press(e));
		this.board.addEventListener('pointermove', e => this.pull(e));
		this.board.addEventListener('pointerup', () => this.letGo());
		this.board.addEventListener('pointercancel', () => this.letGo());
		window.addEventListener('resize', () => this.booth && this.fit());
		window.addEventListener('keydown', e => {
			if (!this.booth) {
				return;
			}

			// the keys of walking too: it is left by its button or Esc
			e.stopPropagation();

			if (e.code === 'Escape') {
				this.close();
			} else if (e.code === 'Enter' && this.prize) {
				this.start();
			}
		}, true);
	}

	public get isOpen(): boolean {
		return this.booth !== null;
	}

	public open(booth: Booth): void {
		this.booth = booth;
		this.element.style.display = 'flex';
		this.start();
	}

	public close(): void {
		const {booth} = this;

		cancelAnimationFrame(this.frame);
		this.booth = this.game = null;
		this.element.style.display = 'none';
		booth?.closed();
	}

	private start(): void {
		this.game = this.booth.name === 'balloon' ? new BalloonGame(Math.random) : new PachinkoGame(Math.random);
		this.prize = '';
		this.pulledFrom = null;
		this.power = 0;
		this.again.style.visibility = 'hidden';
		this.last = performance.now();
		this.fit();
		cancelAnimationFrame(this.frame);
		this.run();
	}

	private get tall(): number {
		return this.booth.name === 'balloon' ? Balloons.tall : Pachinko.tall;
	}

	private fit(): void {
		const wide = Math.min(MostWide, window.innerWidth * WideShare, window.innerHeight * TallShare / this.tall);
		const sharp = Math.min(2, window.devicePixelRatio || 1);

		this.board.style.width = `${wide}px`;
		this.board.style.height = `${wide * this.tall}px`;
		this.board.width = Math.round(wide * sharp);
		this.board.height = Math.round(wide * this.tall * sharp);
	}

	private getPlace(e: PointerEvent): {x: number; y: number} {
		const {left, top, width} = this.board.getBoundingClientRect();

		return {x: (e.clientX - left) / width, y: (e.clientY - top) / width};
	}

	private press(e: PointerEvent): void {
		const {game} = this;
		const {x, y} = this.getPlace(e);

		if (game instanceof BalloonGame) {
			if (!game.isOver) {
				this.booth.sound('shot');
			}

			if (game.shoot(x, y)) {
				this.booth.sound('pop');
			}
		} else if (game && x > Plunger.from && y > Plunger.y - 0.05) {
			this.pulledFrom = y;
			this.board.setPointerCapture?.(e.pointerId);
		}
	}

	private pull(e: PointerEvent): void {
		if (this.pulledFrom !== null) {
			this.power = Math.min(1, Math.max(0, (this.getPlace(e).y - this.pulledFrom) / Plunger.pull));
		}
	}

	private letGo(): void {
		if (this.pulledFrom !== null && this.game instanceof PachinkoGame && this.game.launch(this.power)) {
			this.booth.sound('shot');
		}

		this.pulledFrom = null;
		this.power = 0;
	}

	private readonly run = (): void => {
		const {game, booth} = this;
		const now = performance.now();
		const seconds = Math.min(0.1, (now - this.last) / 1000);

		this.last = now;

		if (game instanceof PachinkoGame) {
			const had = game.ball;

			if (game.update(seconds) > 0) {
				booth.sound('pin');
			}

			if (had && !game.ball) {
				booth.sound('slot');
			}
		} else {
			game.update(seconds);
		}

		if (game.isOver && !this.prize) {
			this.prize = booth.finish(game.score);
			this.again.style.visibility = 'visible';
		}

		this.draw();

		// the last one still bursts
		if (!this.prize || game instanceof BalloonGame) {
			this.frame = requestAnimationFrame(this.run);
		}
	};

	private draw(): void {
		const pen = this.board.getContext('2d');
		const unit = this.board.width;
		const circle = (x: number, y: number, radius: number, color: string): void => {
			pen.fillStyle = color;
			pen.beginPath();
			pen.arc(x * unit, y * unit, radius * unit, 0, Math.PI * 2);
			pen.fill();
		};

		if (this.game instanceof BalloonGame) {
			this.drawBalloons(this.game, pen, unit, circle);
		} else {
			this.drawPachinko(this.game, pen, unit, circle);
		}
	}

	private drawBalloons(game: BalloonGame, pen: CanvasRenderingContext2D, unit: number, circle: (x: number, y: number, radius: number, color: string) => void): void {
		const {radius, seconds} = Balloons;

		pen.fillStyle = '#2a3a5a';
		pen.fillRect(0, 0, unit, this.board.height);

		for (const balloon of game.balloons) {
			const y = getBalloonY(balloon, game.time);

			if (balloon.popped !== null) {
				const share = (performance.now() - (this.burstAt.get(balloon) ?? this.setBurst(balloon))) / 1000 / BurstSeconds;

				if (share < 1) {
					pen.strokeStyle = Colors[balloon.color];
					pen.lineWidth = unit * 0.005;

					for (let i = 0; i < 8; i++) {
						const [dx, dy] = [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)];
						const from = radius + share * 0.08;

						pen.beginPath();
						pen.moveTo((balloon.x + dx * from) * unit, (y + dy * from) * unit);
						pen.lineTo((balloon.x + dx * (from + 0.02)) * unit, (y + dy * (from + 0.02)) * unit);
						pen.stroke();
					}
				}

				continue;
			}

			pen.strokeStyle = 'rgba(255,255,255,.5)';
			pen.lineWidth = 1;
			pen.beginPath();
			pen.moveTo(balloon.x * unit, (y + radius * 0.9) * unit);
			pen.lineTo(balloon.x * unit, (y + radius * 1.9) * unit);
			pen.stroke();
			pen.fillStyle = Colors[balloon.color];
			pen.beginPath();
			pen.ellipse(balloon.x * unit, y * unit, radius * 0.76 * unit, radius * 0.9 * unit, 0, 0, Math.PI * 2);
			pen.fill();
			circle(balloon.x - radius * 0.28, y - radius * 0.36, radius * 0.17, 'rgba(255,255,255,.45)');
		}

		if (game.last) {
			pen.strokeStyle = '#fff';
			pen.lineWidth = unit * 0.005;
			pen.beginPath();
			pen.arc(game.last.x * unit, game.last.y * unit, unit * 0.022, 0, Math.PI * 2);
			pen.stroke();
		}

		this.words.textContent = this.prize || `${Math.max(0, Math.ceil(seconds - game.time))} 秒・命中 ${game.hits}・子彈 ${game.shots}・點氣球射擊`;
	}

	private readonly burstAt: WeakMap<object, number> = new WeakMap();

	private setBurst(balloon: object): number {
		const now = performance.now();

		this.burstAt.set(balloon, now);
		return now;
	}

	private drawPachinko(game: PachinkoGame, pen: CanvasRenderingContext2D, unit: number, circle: (x: number, y: number, radius: number, color: string) => void): void {
		const {slots, floor, ball, pin, tall, seconds} = Pachinko;

		pen.fillStyle = '#8a5a2e';
		pen.fillRect(0, 0, unit, tall * unit);
		pen.fillStyle = '#f3e2b8';
		pen.fillRect(unit * 0.02, 0, unit * 0.96, tall * unit);
		Pins.forEach(({x, y}) => circle(x, y, pin * 1.2, '#b48a2a'));
		pen.textAlign = 'center';
		pen.font = `${Math.round(unit * 0.042)}px sans-serif`;
		slots.forEach((points, i) => {
			pen.fillStyle = game.landed === i && !game.ball ? '#f2b632' : SlotColors[i % 2];
			pen.fillRect((i / slots.length + 0.004) * unit, floor * unit, (1 / slots.length - 0.008) * unit, (tall - floor) * unit);
			pen.fillStyle = '#fff';
			pen.fillText(`${points}`, (i + 0.5) / slots.length * unit, (floor + 0.07) * unit);
		});

		if (game.ball) {
			circle(game.ball.x, game.ball.y, ball, '#8d98a5');
		}

		const {x, y, long} = Plunger;

		pen.fillStyle = 'rgba(0,0,0,.3)';
		pen.fillRect((x - 0.03) * unit, y * unit, 0.06 * unit, long * unit);
		pen.fillStyle = '#f2b632';
		pen.fillRect((x - 0.03) * unit, y * unit, 0.06 * unit, long * this.power * unit);
		circle(x, y + long * this.power, 0.045, '#a3361f');
		this.words.textContent = this.prize || `${Math.max(0, Math.ceil(seconds - game.time))} 秒・${game.score} 分・彈珠 ${game.balls}・右下的桿子往下拉，放開`;
	}
}
