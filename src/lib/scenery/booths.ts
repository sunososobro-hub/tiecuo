// The two games of the night market on the island (#1194): shooting balloons and pachinko. Only their rules, in units of the board:
// x from 0 to 1, y downwards. What is won is in src/resources/reserved/town/play.json; drawn by world/play/BoothPanel.ts

export type Random = () => number;

export const Balloons = {seconds: 30, shots: 12, tall: 0.8, radius: 0.062, columns: 5, rows: 4};
/** A pellet never goes quite where it was aimed */
const Spread = 0.018;
const Bob = 0.018;
const BalloonArea = {x0: 0.14, x1: 0.86, y0: 0.16, y1: 0.72};

interface Balloon {
	x: number;
	y: number;
	color: number;
	phase: number;
	/** Bobs in a second */
	beat: number;
	/** Seconds into the game, or null */
	popped: number | null;
}

export const getBalloonY = ({y, beat, phase}: Balloon, time: number): number => y + Math.sin(time * beat * Math.PI * 2 + phase) * Bob;

export class BalloonGame {
	public readonly balloons: Balloon[];
	public shots: number = Balloons.shots;
	public hits: number = 0;
	public time: number = 0;
	/** Where the last pellet went in */
	public last: {x: number; y: number} = null;

	public constructor(private readonly random: Random) {
		const {columns, rows} = Balloons;
		const {x0, x1, y0, y1} = BalloonArea;

		this.balloons = Array.from({length: columns * rows}, (_, i) => ({
			x: x0 + (x1 - x0) * (i % columns) / (columns - 1), y: y0 + (y1 - y0) * Math.floor(i / columns) / (rows - 1),
			color: Math.floor(random() * 6), phase: random() * Math.PI * 2, beat: 0.5 + random() * 0.6, popped: null
		}));
	}

	public get score(): number {
		return this.hits;
	}

	public get isOver(): boolean {
		return this.shots === 0 || this.time >= Balloons.seconds || this.balloons.every(({popped}) => popped !== null);
	}

	public update(seconds: number): void {
		if (!this.isOver) {
			this.time += seconds;
		}
	}

	/** @returns whether one has burst */
	public shoot(x: number, y: number): boolean {
		if (this.isOver) {
			return false;
		}

		const [angle, off] = [this.random() * Math.PI * 2, this.random() * Spread];

		this.shots--;
		this.last = {x: x + Math.cos(angle) * off, y: y + Math.sin(angle) * off};

		const hit = this.balloons.filter(({popped}) => popped === null)
			.map(balloon => ({balloon, away: Math.hypot(balloon.x - this.last.x, getBalloonY(balloon, this.time) - this.last.y)}))
			.filter(({away}) => away < Balloons.radius).sort((a, b) => a.away - b.away)[0];

		if (!hit) {
			return false;
		}

		hit.balloon.popped = this.time;
		this.hits++;
		return true;
	}
}

export const Pachinko = {seconds: 60, balls: 10, tall: 1.5, ball: 0.022, pin: 0.011, floor: 1.38, slots: [10, 30, 50, 100, 50, 30, 10]};
const [PinRows, PinColumns, PinTop, PinStep] = [9, 8, 0.3, 0.1];
const Gravity = 1.9;
/** Of its speed what a ball keeps when it comes off a pin, and how much of that goes astray */
const [Bounce, Astray] = [0.55, 0.18];
const Wall = 0.02;
const Step = 1 / 120;
const [EntryLeft, EntryRight, EntrySpeed] = [0.12, 0.88, 0.25];
/** A hand is never quite steady */
const Unsteady = 0.03;

export const Pins: {x: number; y: number}[] = Array.from({length: PinRows}, (_, row) => (
	Array.from({length: PinColumns - row % 2}, (__, i) => ({x: (i + 0.5 + row % 2 / 2) / PinColumns, y: PinTop + row * PinStep}))
)).flat();

export class PachinkoGame {
	public balls: number = Pachinko.balls;
	public ball: {x: number; y: number; vx: number; vy: number} = null;
	public score: number = 0;
	public time: number = 0;
	/** The slot the last ball fell into, or null */
	public landed: number | null = null;
	private rest: number = 0;

	public constructor(private readonly random: Random) {}

	public get isOver(): boolean {
		return !this.ball && (this.balls === 0 || this.time >= Pachinko.seconds);
	}

	/** @param power 0 to 1: the harder the plunger is let go the farther across it comes in. @returns whether there was a ball to launch */
	public launch(power: number): boolean {
		if (this.ball || this.isOver) {
			return false;
		}

		this.balls--;
		this.ball = {
			x: EntryLeft + (EntryRight - EntryLeft) * Math.min(1, Math.max(0, power)) + (this.random() - 0.5) * 2 * Unsteady, y: 0.05,
			vx: (this.random() - 0.5) * 0.2, vy: EntrySpeed
		};
		return true;
	}

	/** @returns how often it hit a pin */
	public update(seconds: number): number {
		if (this.isOver) {
			return 0;
		}

		let hits = 0;

		this.time += seconds;
		this.rest += seconds;

		for (; this.rest >= Step; this.rest -= Step) {
			hits += this.ball ? this.fall() : 0;
		}

		return hits;
	}

	private fall(): number {
		const {ball} = this;
		let hits = 0;

		ball.vy += Gravity * Step;
		ball.x += ball.vx * Step;
		ball.y += ball.vy * Step;

		const edge = Wall + Pachinko.ball;

		if (ball.x < edge || ball.x > 1 - edge) {
			ball.x = Math.min(1 - edge, Math.max(edge, ball.x));
			ball.vx *= -Bounce;
		}

		for (const pin of Pins) {
			const [dx, dy] = [ball.x - pin.x, ball.y - pin.y];
			const away = Math.hypot(dx, dy);
			const least = Pachinko.ball + Pachinko.pin;

			if (away >= least || away === 0) {
				continue;
			}

			const [nx, ny] = [dx / away, dy / away];
			const into = ball.vx * nx + ball.vy * ny;

			ball.x = pin.x + nx * least;
			ball.y = pin.y + ny * least;

			if (into < 0) {
				ball.vx -= (1 + Bounce) * into * nx;
				ball.vy -= (1 + Bounce) * into * ny;
				// straight on top of a pin it would stay there
				ball.vx += (this.random() - 0.5) * 2 * Astray;
				hits++;
			}
		}

		if (ball.y >= Pachinko.floor) {
			this.landed = Math.min(Pachinko.slots.length - 1, Math.max(0, Math.floor(ball.x * Pachinko.slots.length)));
			this.score += Pachinko.slots[this.landed];
			this.ball = null;
		}

		return hits;
	}
}

/** What is given for so many points: the first of `prizes`, the best one first, that asks for no more */
export const getPrize = (prizes: [least: number, name: string][], score: number): string => (
	(prizes.find(([least]) => score >= least) ?? prizes[prizes.length - 1])[1]
);
