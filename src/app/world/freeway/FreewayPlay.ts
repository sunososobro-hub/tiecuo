// 「國道」 (#1566): finds the carriageway from "freeway".from to .to of config.json, puts the player's car on it and drives it along
// the lanes. What happens on it is src/lib/game/freeway.ts; this puts it on the map and on the screen. Loaded only in this mode

import type SystemManager from "../../SystemManager";
import ControlsSystem from "../../systems/ControlsSystem";
import RideSystem, {Owned, RideWatcher} from "../../systems/RideSystem";
import StreetSystem from "../../systems/StreetSystem";
import TerrainSystem from "../../systems/TerrainSystem";
import {playHomeNext, reloadOffIsland} from "../../menu/menuState";
import planRun, {PlannedRun} from "../run/planRun";
import type {DriveInput, DriveState} from "../../vehicles/drive";
import {createVehicle, Vehicle} from "../../../lib/game/traffic";
import {RoadRank} from "../../../lib/game/cars";
import {createFreeway, Driver, FreewayRules, FreewayState, setAuto, stepFreeway} from "../../../lib/game/freeway";
import MathUtils from "../../../lib/math/MathUtils";
import FreewayHud from "./FreewayHud";

const StandSeconds = 60;

interface Shown {
	vehicle: Vehicle;
	pose: {x: number; z: number; heading: number};
	height: number | null;
}

export default class FreewayPlay implements RideWatcher {
	public isHeld: boolean = false;
	private readonly hud: FreewayHud;
	private readonly controls: ControlsSystem;
	private readonly ride: RideSystem;
	private readonly street: StreetSystem;
	private plan: PlannedRun = null;
	/** Metres from the start to each point of the way */
	private along: number[] = [];
	private state: FreewayState = null;
	private bike: Owned = null;
	private readonly shown: Map<number, Shown> = new Map();
	private isFlashAsked: boolean = false;
	private steered: number = 0;

	public constructor(private readonly systemManager: SystemManager) {
		this.controls = systemManager.getSystem(ControlsSystem);
		this.ride = systemManager.getSystem(RideSystem);
		this.street = systemManager.getSystem(StreetSystem);
		this.hud = new FreewayHud({
			flash: (): void => {
				this.isFlashAsked = true;
			},
			auto: (): void => {
				if (this.state) {
					setAuto(this.state, !this.state.isAuto);
				}
			},
			again: (): void => {
				this.start();
			},
			home: (): void => {
				playHomeNext();
				reloadOffIsland();
			}
		});
		window.addEventListener('keydown', e => {
			if (e.repeat) {
				return;
			}

			if (e.code === 'KeyK') {
				this.isFlashAsked = true;
			} else if (e.code === 'KeyR' && this.state?.over) {
				this.start();
			}
		});
		this.ride.watcher = this;
		this.load();
	}

	public setShown(isShown: boolean): void {
		this.hud.setShown(isShown);
	}

	public bump(): void {
	}

	public mayCall(): boolean {
		return false;
	}

	private async load(): Promise<void> {
		this.hud.say(FreewayRules.words.loading);

		const [from, to] = [FreewayRules.from, FreewayRules.to].map(([lat, lon]) => ({lat, lon}));
		const plan = await planRun({from, to}, {motorway: 1}).catch((e): string => {
			console.warn('No way was found', e);

			return FreewayRules.words.failed;
		});

		if (typeof plan === 'string') {
			this.hud.say(plan);
			return;
		}

		this.plan = plan;
		this.along = [0];

		for (let i = 1; i < plan.points.length; i++) {
			const [[ax, az], [bx, bz]] = [plan.points[i - 1], plan.points[i]];

			this.along.push(this.along[i - 1] + Math.hypot(bx - ax, bz - az) / plan.scale);
		}

		await this.start();
	}

	/** Where the way is after so many metres, `aside` metres to the right of its middle, map units */
	private place(s: number, aside: number): {x: number; z: number; heading: number} {
		const {points, scale} = this.plan;
		let i = 1;

		while (i < points.length - 1 && this.along[i] < s) {
			i++;
		}

		const [[ax, az], [bx, bz]] = [points[i - 1], points[i]];
		const length = this.along[i] - this.along[i - 1] || 1;
		const t = Math.max(0, Math.min(1, (s - this.along[i - 1]) / length));
		const heading = Math.atan2(bx - ax, bz - az);

		return {
			x: ax + (bx - ax) * t - Math.cos(heading) * aside * scale,
			z: az + (bz - az) * t + Math.sin(heading) * aside * scale,
			heading
		};
	}

	private aside(lane: number): number {
		return (lane - (this.state.lanes - 1) / 2) * FreewayRules.laneWidth;
	}

	private async start(): Promise<void> {
		if (!this.plan) {
			return;
		}

		const halves = [...this.plan.halves].sort((a, b) => a - b);
		const lanes = Math.max(2, Math.min(4, Math.round(halves[halves.length >> 1] * 2 / 3)));

		this.state = null;
		this.clearOthers();
		this.hud.close();
		this.hud.say(FreewayRules.words.loading);

		const state = createFreeway(lanes, this.along[this.along.length - 1]);
		const spot = this.place(state.s, (state.lane - (lanes - 1) / 2) * FreewayRules.laneWidth);

		if (Math.hypot(this.controls.personPosition.x - spot.x, this.controls.personPosition.z - spot.z) > 200 * this.plan.scale) {
			await this.controls.visit(spot.x, spot.z, MathUtils.normalizeAngle(Math.PI / 2 - spot.heading), StandSeconds);
		}

		for (let waited = 0; !(this.controls.walkState === 'walking' && this.ride.isGroundAt(spot.x, spot.z)); waited++) {
			if (waited > StandSeconds * 4) {
				this.hud.say(FreewayRules.words.failed);
				return;
			}

			await new Promise(done => setTimeout(done, 250));
		}

		this.state = state;
		this.bike = this.ride.putOnNew('car', spot);
		this.hud.say(null);
	}

	/** In place of the driving of the car (`Ride.move`): the same keys and pedals, one lane for each push to a side */
	public move(input: DriveInput, pose: DriveState, seconds: number): void {
		const state = this.state;

		if (!state) {
			pose.speed = 0;
			return;
		}

		const side = input.steer > 0.5 ? 1 : input.steer < -0.5 ? -1 : 0;
		const change = side !== 0 && this.steered !== side ? side : 0;

		this.steered = side;
		stepFreeway(state, {
			throttle: input.handbrake ? -1 : input.throttle, change: change as -1 | 0 | 1, flash: this.isFlashAsked
		}, Math.min(seconds, 0.2));

		if (this.isFlashAsked) {
			this.isFlashAsked = false;
			this.hud.flash();
		}

		const drift = (state.want - state.lane) * 0.12;
		const spot = this.place(state.s, this.aside(state.lane));

		pose.x = spot.x;
		pose.z = spot.z;
		pose.heading = spot.heading - Math.max(-0.12, Math.min(0.12, drift));
		pose.speed = state.speed;
		pose.slide = 0;
		pose.run += state.speed * seconds;
		this.bike.vehicle.s = pose.run;
	}

	private clearOthers(): void {
		this.shown.clear();
		this.street.guests.length = 0;
		this.street.blinkers.length = 0;
	}

	private getHeight(x: number, z: number): number {
		return this.systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(x, z, true) ?? 0;
	}

	private showOthers(): void {
		const {collision} = this.controls;
		const ids: Set<number> = new Set();

		this.street.guests.length = 0;
		this.street.blinkers.length = 0;

		for (const car of this.state.cars) {
			ids.add(car.id);

			if (!this.shown.has(car.id)) {
				// a number of its own gives the same car every time
				let seed = car.id * 0.618 + 0.17;
				const random = (): number => (seed = (seed * 9301 + 0.2113) % 1);
				const vehicle = createVehicle(RoadRank.Main, false, random, car.id, true, true);

				this.shown.set(car.id, {vehicle, pose: {x: 0, z: 0, heading: 0}, height: null});
			}

			const one = this.shown.get(car.id);
			const spot = this.place(car.s, this.aside(car.lane));

			Object.assign(one.pose, spot);
			one.vehicle.s = car.s;

			// up where the player is, on a viaduct
			const deck = collision.getDeckHeight(spot.x, spot.z, one.height ?? this.controls.feetHeight);

			one.height = deck;

			if (deck !== null) {
				collision.putOnDeck(one.pose, spot.x, spot.z, deck);
			}

			this.street.guests.push(one);
			this.addBlinker(car, spot, deck ?? this.getHeight(spot.x, spot.z));
		}

		for (const id of Array.from(this.shown.keys())) {
			if (!ids.has(id)) {
				this.shown.delete(id);
			}
		}
	}

	/** The indicator of one that is about to move over, at both ends of that side */
	private addBlinker(car: Driver, spot: {x: number; z: number; heading: number}, height: number): void {
		const side = car.mood === 'signal' ? 1 : car.mood === 'gone' && car.want !== car.lane ? 1 : 0;

		if (!side) {
			return;
		}

		const way = car.mood === 'signal' ? (Math.round(car.lane) < this.state.lanes - 1 ? 1 : -1) : Math.sign(car.want - car.lane);
		const [sin, cos] = [Math.sin(spot.heading) * this.plan.scale, Math.cos(spot.heading) * this.plan.scale];

		for (const ahead of [-car.length / 2, car.length / 2]) {
			this.street.blinkers.push({
				x: spot.x + sin * ahead - cos * way * 0.85, y: height + 0.9, z: spot.z + cos * ahead + sin * way * 0.85
			});
		}
	}

	public update(): void {
		if (!this.state) {
			return;
		}

		this.showOthers();
		this.hud.show(this.state);
	}
}
