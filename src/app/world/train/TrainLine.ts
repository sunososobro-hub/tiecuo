import {createRailPath, createRailState, fitRail, placeRail, RailPath, RailSpec, stepRail} from '../../../../partmoor/rail/src/people/ride/rail.js';
import Cutting, {Alignment, isInCorridor} from "~/lib/scenery/trainGround";
import type {GroundCut} from "~/app/three/ringGrid";
import type {Underpass} from "~/app/world/train/clearDecks";
import {buildProfile, getStation, getTrainInput, isInside, isUnderStreet, LineData, Profile, ProfileStep, TrainSettings} from "~/lib/scenery/train";

// Where the train of the line is and where one may stand (#1163). No picture here: three/train/line.ts draws what this
// says. Meters north and east of the line's origin, heights in meters; the game's map units are the caller's business

/** Meters under the rail of the path from which the land covers the track */
const Buried = 0.2;
/** Meters of open track after which the land before a mouth counts as cleared of it */
const Open = 40;

/** Meters beside a car from which one gets in */
const Reach = 2.5;
/** Meters up from the feet a platform is stepped onto */
const Step = 2.2;
/** Meters the nose is ahead of the `distance` of `rail` (`front` of its cars) */
const Nose = 0.95;

export interface Spot {x: number; z: number; y: number}

export default class TrainLine {
	/** The newest one: three/train/line.ts makes it, and #1282 is rebuilding that file while world/train/passenger.ts has to find it */
	public static newest: TrainLine = null;
	/** As `rail` has it: along `path`, which runs the way the train faces */
	private rail: ReturnType<typeof createRailState>;
	/** 1 towards the far end of the line; -1 after turning round at it (#1283): `rail` drives backwards at a crawl only */
	public facing: 1 | -1 = 1;
	private readonly land: (number | null)[];
	private profile: Profile;
	private path: RailPath;
	/** Counts up when the heights changed: what is drawn has to follow */
	public version: number = 0;
	private readonly track: Alignment;

	public constructor(
		private readonly THREE: object, public readonly line: LineData, public readonly settings: TrainSettings,
		startName: string = settings.starts[settings.home].name
	) {
		this.land = new Array(Math.floor((line.to - line.from) / ProfileStep) + 1).fill(null);
		this.track = new Alignment(line.path, 20);
		this.rebuild();
		// the middle of the train at the station begun at
		const start = line.stations.find(s => s.name === startName) ?? line.stations[0];
		this.rail = createRailState({distance: start.distance + this.length / 2});
		TrainLine.newest = this;
	}

	/** Meters along the line of the end of the train towards its far end, and m/s, under 0 towards the near one */
	public get state(): ReturnType<typeof createRailState> {
		return this.facing > 0 ? this.rail : {...this.rail, distance: this.mirror(this.rail.distance), speed: -this.rail.speed};
	}

	/** From the distance of a train facing one way to that of the same train facing the other, and back */
	private mirror(distance: number): number {
		return this.line.from + this.line.to - distance + this.length - 2 * Nose;
	}

	/** The driver walks to the other end: the train stays where it is and faces the other way */
	public turnRound(): void {
		this.rail = createRailState({distance: this.mirror(this.rail.distance)});
		this.facing = -this.facing as 1 | -1;
		this.layPath();
	}

	public get spec(): RailSpec {
		const {maxSpeed, acceleration, braking, drag, cars, length, spacing, wheelbase, coupling} = this.settings;

		return {maxSpeed, acceleration, braking, drag, cars, length, spacing, wheelbase, coupling, loop: false};
	}

	/** The whole train, meters */
	public get length(): number {
		const {cars, length, coupling} = this.settings;

		return cars * length + (cars - 1) * coupling;
	}

	/** The point of the line at d, north and east */
	private along(d: number): {x: number; z: number; theirY: number} {
		const {path} = this.line;
		let low = 0;
		let high = path.length - 1;

		while (high - low > 1) {
			const middle = (low + high) >> 1;

			if (path[middle][0] > d) high = middle;
			else low = middle;
		}

		const [a, b] = [path[low], path[high]];
		const share = Math.max(0, Math.min(1, (d - a[0]) / (b[0] - a[0] || 1)));

		return {x: a[1] + (b[1] - a[1]) * share, z: a[2] + (b[2] - a[2]) * share, theirY: a[3] + (b[3] - a[3]) * share};
	}

	/**
	 * Looks at the land under the line wherever it is not known yet. `ground` answers null where the map has not come.
	 * True when the track moved
	 */
	public refresh(ground: (x: number, z: number) => number | null): boolean {
		let changed = false;

		for (let i = 0; i < this.land.length; i++) {
			if (this.land[i] !== null) {
				continue;
			}

			const {x, z} = this.along(this.line.from + i * ProfileStep);
			const height = ground(x, z);

			if (height !== null) {
				this.land[i] = height;
				changed = true;
			}
		}

		if (changed) {
			this.rebuild();
		}

		return changed;
	}

	/** Is the land under the line known from `from` to `to` meters along it */
	public isKnown(from: number, to: number): boolean {
		const first = Math.max(0, Math.floor((from - this.line.from) / ProfileStep));
		const last = Math.min(this.land.length - 1, Math.ceil((to - this.line.from) / ProfileStep));

		return this.land.slice(first, last + 1).every(h => h !== null);
	}

	/** Meters of height the track is raised by at d: add what the shape says of itself */
	public base(d: number): number {
		return this.profile.at(d);
	}

	/** The land at d as far as it is known */
	private landAt(d: number): number | null {
		const at = Math.max(0, Math.min(this.land.length - 1, (d - this.line.from) / ProfileStep));
		const [low, high] = [this.land[Math.floor(at)], this.land[Math.ceil(at)]];

		return low === null || high === null ? null : low + (high - low) * (at - Math.floor(at));
	}

	/** Where a mouth is an end of the line there is none: the tunnel goes on past what is driven */
	private isMouth(d: number): boolean {
		return d > this.line.from && d < this.line.to;
	}

	/**
	 * How far in the ground is taken away behind a mouth: as long as it lies inside the tunnel. A hill covers its tunnel at
	 * once. Where the land is low there it stands in the way of the train, a heap on the track seen from inside; so up to
	 * `underground.inside` meters, and what is as high as the cars or more stays. Of the tunnel the line begins in the roof
	 * stands out of the land for a long way: up to where the land covers the roof, or it would lie across the inside
	 */
	private getDeepEnd(a: number, b: number, mouth: number): number {
		const isStart = !this.isMouth(a) && mouth === b;
		const {roof, inside} = this.settings.underground;
		const high = isStart ? roof : this.settings.over.headroom;
		const inward = mouth === a ? 1 : -1;
		const most = isStart ? b - a : Math.min(inside, (b - a) / 2);
		let d = mouth;

		for (let away = 0; away <= most; away += 5) {
			d = mouth + inward * away;
			const land = this.landAt(d);

			if (land === null || land >= this.profile.at(d) + this.along(d).theirY + high) {
				break;
			}
		}

		return d;
	}

	/**
	 * Before each mouth of a tunnel, as far out as the land covers the track: what is to be cut down. The track stays
	 * where it is, so the floor goes by it
	 */
	public getCuttings(mouths: number[][] = this.line.mouths): Cutting[] {
		const {cutting, corridor, portal} = this.settings;
		const floorAt = (d: number): number => this.profile.at(d) + this.along(d).theirY - cutting.depth;

		return mouths.flatMap(([a, b]) => [[a, -1], [b, 1]].filter(([mouth]) => this.isMouth(mouth)).map(([mouth, way]) => {
			const end = this.getDeepEnd(a, b, mouth);

			let reach = portal;

			for (let away = ProfileStep, gap = 0; away <= cutting.most && gap <= Open; away += ProfileStep) {
				const d = mouth + way * away;
				const land = this.landAt(d);

				if (land !== null && land > this.profile.at(d) + this.along(d).theirY - Buried) {
					reach = Math.max(reach, away);
					gap = 0;
				} else {
					gap += ProfileStep;
				}
			}

			const open = mouth + way * (reach + ProfileStep);
			const [from, to] = [Math.min(open, end - way * ProfileStep * 2), Math.max(open, end - way * ProfileStep * 2)];

			return new Cutting(
				this.line.path.filter(([d]) => d > from - ProfileStep && d < to + ProfileStep), end, open, floorAt, corridor, cutting
			);
		}));
	}

	/**
	 * A face just inside each mouth, seen from outside only: the ground is of one height, so the hill under the roof would
	 * show through the door frame. Of each the corners of two triangles, north, height, east
	 */
	public getShades(): {mouth: number; corners: number[]}[] {
		return this.line.mouths.flatMap(([a, b]) => [[a, 1], [b, -1]].filter(([mouth]) => this.isMouth(mouth)).map(([mouth, inward]) => {
			// of the tunnel the line begins in, deep inside, between its walls
			const {left, right, height, inset} = this.isMouth(a) ? this.settings.shade : this.settings.underground.shade;
			// the other mouths keep it in their door frame
			const d = (this.isMouth(a) ? mouth : this.getDeepEnd(a, b, mouth)) + inward * inset;
			const [here, before, after] = [this.along(d), this.along(d - 1), this.along(d + 1)];
			const length = Math.hypot(after.x - before.x, after.z - before.z);
			const [north, east] = [(after.x - before.x) / length, (after.z - before.z) / length];
			const rail = this.profile.at(d) + here.theirY;
			const corner = (side: number, up: number): number[] => [here.x - east * side, rail + up, here.z + north * side];
			const low = -this.settings.cutting.depth - 0.5;
			// the two lower corners and the two upper ones, turned so that the front looks out of the tunnel
			const [near, far] = inward > 0 ? [right, -left] : [-left, right];
			const [p, q, r, s] = [corner(near, low), corner(far, low), corner(far, height), corner(near, height)];

			return {mouth, corners: [p, r, q, p, s, r].flat()};
		}));
	}

	/**
	 * What a bridge across the line has to clear, in Mercator meters (`settings.over`). Nothing over a tunnel, and nothing
	 * where the land is not known yet
	 * @param thickness meters from the underside of such a deck to its top
	 */
	public getUnderpass(origin: {x: number; y: number}, scale: number, thickness: number, steepest: number): Underpass {
		const {body, over} = this.settings;
		// the widest deck with its walks reaches in from so far
		const path = new Alignment(this.line.path, Math.max(...body) + 30);

		return {
			thickness,
			steepest,
			at: (x, z, half): {from: number; to: number} | null => {
				const beside = path.find((x - origin.x) / scale, (z - origin.y) / scale);

				if (!beside || !isInCorridor(beside, body, half / scale) ||
					this.line.mouths.some(([a, b]) => beside.d >= a && beside.d <= b) || !this.isKnown(beside.d - 20, beside.d + 20)) {
					return null;
				}

				const rail = this.profile.at(beside.d) + this.along(beside.d).theirY;

				return {from: (rail - over.below) * scale, to: (rail + over.headroom) * scale};
			}
		};
	}

	/**
	 * What the ground has to give way to: the cuttings before the mouths, and the track, where nothing grows. In Mercator
	 * meters, of which `scale` are a meter here and `origin` is where the line's are counted from. `shape` changes when the
	 * cuttings do, which land far down the line does not do
	 */
	public getGroundCut(origin: {x: number; y: number}, scale: number): {cut: GroundCut; shape: string} {
		// only by land that is there: a floor from a guess would take the hill away. Each tunnel by its own land
		const cuttings = this.getCuttings(this.line.mouths.filter(([a, b]) =>
			this.isKnown(this.isMouth(a) ? a - 100 : Math.max(a, b - 200), (this.isMouth(b) ? b : a) + 100)));
		const boxes = cuttings.map(({box}) => box);
		const toLine = (x: number, z: number): [number, number] => [(x - origin.x) / scale, (z - origin.y) / scale];

		return {
			shape: JSON.stringify(cuttings.map(({open, mouth, floorAt}) =>
				[open, ...Array.from({length: 17}, (_, i) => Math.round(floorAt(open + (mouth - open) * i / 16) * 10))])),
			cut: {
				box: [
					origin.x + Math.min(...boxes.map(b => b[0])) * scale, origin.y + Math.min(...boxes.map(b => b[1])) * scale,
					origin.x + Math.max(...boxes.map(b => b[2])) * scale, origin.y + Math.max(...boxes.map(b => b[3])) * scale
				],
				top: (x, z, grid): number => {
					const [north, east] = toLine(x, z);
					let top = Infinity;

					for (const cutting of cuttings) {
						const [x0, z0, x1, z1] = cutting.box;

						if (north > x0 && north < x1 && east > z0 && east < z1) {
							top = Math.min(top, cutting.top(north, east, grid / scale));
						}
					}

					return top * scale;
				},
				isCleared: (x, z): boolean => {
					const beside = this.track.find(...toLine(x, z));

					return !!beside && isInCorridor(beside, this.settings.corridor, 1) && !isUnderStreet(this.line, beside.d);
				}
			}
		};
	}

	private rebuild(): void {
		this.profile = buildProfile(this.line, this.land, this.settings.lift, this.settings.portal);
		this.layPath();
		this.version++;
	}

	private layPath(): void {
		const {path, from, to} = this.line;
		const points = path.map(([d, x, z, y]) => ({x, z, y: this.profile.at(d) + y, distance: this.facing > 0 ? d : from + to - d}));

		this.path = createRailPath(this.THREE, this.facing > 0 ? points : points.reverse());
	}

	/** One frame of driving; `throttle` 1 is towards the far end of the line */
	public step(throttle: number, handbrake: boolean, seconds: number): void {
		stepRail(this.rail, getTrainInput(throttle * this.facing, handbrake, this.rail.speed), this.path, this.spec, seconds);
	}

	public stop(): void {
		this.rail.speed = 0;
	}

	public moveTo(d: number): void {
		this.rail.distance = fitRail(this.path, this.facing > 0 ? d : this.mirror(d), this.spec);
		this.rail.speed = 0;
	}

	/** Car 0 is the one the train goes with first */
	public placeCar(car: number): ReturnType<typeof placeRail> {
		return placeRail(this.path, this.rail.distance, this.spec, car);
	}

	/**
	 * The eyes of somebody at a window, and the way their seat faces: it stays as it is when the train turns round. In
	 * the car nearest the far end of the line, `seat` from its middle
	 */
	public getSeat(): Spot & {heading: number} {
		const {cars, seat} = this.settings;
		const at = this.placeCar(this.facing > 0 ? 0 : cars - 1);
		const heading = this.facing > 0 ? at.heading : at.heading + Math.PI;
		const [sin, cos] = [Math.sin(heading), Math.cos(heading)];

		return {
			x: at.x + cos * seat.left + sin * seat.forward, z: at.z - sin * seat.left + cos * seat.forward,
			y: at.y + seat.up, heading
		};
	}

	/** The eyes just ahead of the nose, the way it goes */
	public getFront(): Spot & {heading: number} {
		const {length, front} = this.settings;
		const at = this.placeCar(0);
		const ahead = length / 2 + front.ahead;

		return {
			x: at.x + Math.sin(at.heading) * ahead, z: at.z + Math.cos(at.heading) * ahead, y: at.y + front.up, heading: at.heading
		};
	}

	/** d at the middle of the train */
	public get middle(): number {
		return this.state.distance - this.length / 2;
	}

	/** The middle of the train, and the way the line goes there */
	public get pose(): {x: number; y: number; z: number; heading: number} {
		const at = this.path.at(this.facing > 0 ? this.middle : this.line.from + this.line.to - this.middle);

		return this.facing > 0 ? at : {...at, heading: at.heading + Math.PI};
	}

	public get station(): string | null {
		return getStation(this.line, this.middle)?.name ?? null;
	}

	public get isInTunnel(): boolean {
		return this.line.tunnels.some(([a, b]) => this.state.distance > a && this.state.distance - this.length < b);
	}

	/** Is somebody standing at (x, z) with their feet at `y` beside a car */
	public isBeside(x: number, z: number, y: number): boolean {
		const {cars, length, width} = this.settings;

		for (let car = 0; car < cars; car++) {
			const at = this.placeCar(car);
			const [dx, dz] = [x - at.x, z - at.z];
			const forward = dx * Math.sin(at.heading) + dz * Math.cos(at.heading);
			const left = dx * Math.cos(at.heading) - dz * Math.sin(at.heading);
			const gap = Math.hypot(Math.max(0, Math.abs(left) - width / 2), Math.max(0, Math.abs(forward) - length / 2));

			if (gap < Reach && Math.abs(y - at.y) < Step + 0.8) {
				return true;
			}
		}

		return false;
	}

	/** Is (x, z) on a platform under a roof of a tunnel: the land is over it */
	public isUnderground(x: number, z: number): boolean {
		return this.line.platforms.some(({d, corners}) => this.line.mouths.some(([a, b]) => d >= a && d <= b) && isInside(x, z, corners));
	}

	/** May one get out here: anywhere in the open, and in a tunnel only onto a platform */
	public get canGetOut(): boolean {
		if (!this.isInTunnel) {
			return true;
		}

		const spot = this.exitSpot(() => false);

		return !!spot;
	}

	/** The top of the platform under (x, z) that somebody with feet at `y` stands on or steps up to, or null */
	public floor(x: number, z: number, y: number): number | null {
		let best: number = null;

		for (const platform of this.line.platforms) {
			if (!isInside(x, z, platform.corners)) {
				continue;
			}

			const top = this.base(platform.d) + platform.y;

			if (top - y < Step && (best === null || top > best)) {
				best = top;
			}
		}

		return best;
	}

	/**
	 * Where one stands after getting out: beside a car on a platform, or else the first place beside one that `isFree`
	 * takes. Null: nowhere
	 */
	public exitSpot(isFree: (x: number, z: number) => boolean): Spot | null {
		const {cars, width} = this.settings;
		let fallback: Spot = null;

		for (let car = 0; car < cars; car++) {
			const at = this.placeCar(car);

			for (const side of [1, -1]) {
				for (const away of [0.9, 1.6, 2.6]) {
					const left = side * (width / 2 + away);
					const [x, z] = [at.x + Math.cos(at.heading) * left, at.z - Math.sin(at.heading) * left];
					const top = this.floor(x, z, at.y);

					if (top !== null && top > at.y) {
						return {x, z, y: top};
					}

					if (!fallback && isFree(x, z)) {
						fallback = {x, z, y: at.y};
					}
				}
			}
		}

		return fallback;
	}
}
