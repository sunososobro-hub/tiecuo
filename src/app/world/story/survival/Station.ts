import {isOverlapping} from "../../../../lib/game/footprint";
import {burn, countAhead, Filling, getFillSeconds, getOthersTank} from "../../../../lib/game/story/fuel";
import {planFuelLine, Waiting} from "../../../../lib/game/story/fuelLine";
import type {Outbreak} from "../../../../lib/game/story/scenario";
import {fillIn, FuelWords} from "../../../../lib/game/story/words";
import {getFootprint, Lane} from "../../../../lib/game/traffic";
import type {Owned} from "../../../systems/RideSystem";
import type {CardView} from "./CounterCard";

/** Metres from the middle of the station: to see its line of cars, to read what is up there, and to fill up */
const Reach = 170;
const ReadReach = 30;
const PumpReach = 24;
/** Slower than this one stands, m/s */
const Standing = 0.6;
const LookEvery = 1;
/** 估：油箱這麼滿就不用再加 */
const Full = 0.97;

export interface StationPlace {
	findStation(x: number, z: number, reach: number): {id: number; x: number; z: number} | null;
	getLanes(): readonly Lane[];
	/** The vehicles somebody has been in */
	getOwned(): readonly Owned[];
}

export interface StationNow {
	hasQueue: boolean;
	isGone: boolean;
	/** At most so many vehicles in the line */
	most: number;
}

/** The tanks of what one drives, and the filling station near by with its line of cars (#1148, W3) */
export default class Station {
	/** Drawn by StreetSystem; the player cannot get into them */
	public waiting: Waiting[] = [];
	private site: {id: number; x: number; z: number} = null;
	private plannedFor: number = null;
	private wait: number = 0;
	private filling: Filling = null;
	private readonly tanks: WeakMap<Owned, number> = new WeakMap();
	private readonly run: WeakMap<Owned, number> = new WeakMap();

	/** @param own what is in the player's own car */
	public constructor(
		private readonly place: StationPlace, private readonly fuel: Outbreak['fuel'], private readonly words: FuelWords, private own: number
	) {
	}

	/** The one that came with the player: its tank is kept with the game */
	private ownCar: Owned = null;

	public adopt(owned: Owned): void {
		this.ownCar = owned;
		this.tanks.set(owned, this.own);
	}

	/** One that was kept with the game stands there again (W8) */
	public restore(owned: Owned, share: number, isOwn: boolean): void {
		if (isOwn) {
			this.own = share;
			this.adopt(owned);
		} else {
			this.tanks.set(owned, share);
		}
	}

	public isOwn(owned: Owned): boolean {
		return owned === this.ownCar;
	}

	/** To be kept: of the vehicle one sits in, which is the player's when the page comes back, or of the player's own */
	public getKept(driven: Owned | null): number {
		return driven ? this.getTank(driven) : this.own;
	}

	public getTank(owned: Owned): number {
		if (!this.tanks.has(owned)) {
			const {vehicle: {type, kind, paint, rider}} = owned;
			this.tanks.set(owned, getOthersTank([type, kind, paint, rider].join()));
		}

		return this.tanks.get(owned);
	}

	private setTank(owned: Owned, share: number): void {
		this.tanks.set(owned, share);

		if (owned === this.ownCar) {
			this.own = share;
		}
	}

	/** After every frame of driving. True when there is nothing left to drive with */
	public drive(owned: Owned): boolean {
		const run = Math.abs(owned.pose.run);
		const metres = Math.abs(run - (this.run.get(owned) ?? run));

		this.run.set(owned, run);
		this.setTank(owned, burn(this.getTank(owned), metres, this.fuel));

		return this.getTank(owned) === 0;
	}

	public clear(): void {
		this.waiting = [];
		this.plannedFor = null;
		this.wait = 0;
		this.filling = null;
	}

	public update(x: number, z: number, scale: number, seconds: number, now: StationNow, driven: Owned | null): void {
		this.wait -= seconds;

		if (this.wait <= 0) {
			this.wait = LookEvery;
			this.look(x, z, scale, now);
		}

		this.fill(x, z, scale, seconds, now, driven);
	}

	private look(x: number, z: number, scale: number, {hasQueue, isGone, most}: StationNow): void {
		this.site = this.place.findStation(x, z, Reach);

		if (!this.site || !hasQueue || isGone) {
			this.waiting = [];
			this.plannedFor = null;

			return;
		}

		if (this.plannedFor === this.site.id) {
			return;
		}

		const own = this.place.getOwned().map(({vehicle, pose}) => getFootprint(vehicle, pose));

		this.waiting = planFuelLine(this.place.getLanes(), this.site.id, this.site.x, this.site.z, scale, most)
			.filter(one => !own.some(other => isOverlapping(getFootprint(one.vehicle, one), other, scale, 1)));
		// the road may not have come yet
		this.plannedFor = this.waiting.length > 0 ? this.site.id : null;
	}

	private getAway(x: number, z: number, scale: number): number {
		return this.site ? Math.hypot(this.site.x - x, this.site.z - z) / scale : Infinity;
	}

	private canFill(x: number, z: number, scale: number, {isGone}: StationNow, driven: Owned | null): boolean {
		return driven !== null && !isGone && Math.abs(driven.pose.speed) < Standing && this.getAway(x, z, scale) < PumpReach;
	}

	private fill(x: number, z: number, scale: number, seconds: number, now: StationNow, driven: Owned | null): void {
		if (!this.filling) {
			return;
		}

		if (!this.canFill(x, z, scale, now, driven)) {
			this.filling = null;
			return;
		}

		this.filling.waited += seconds;

		if (this.filling.waited >= getFillSeconds(this.fuel, now.hasQueue)) {
			this.setTank(driven, 1);
			this.filling = null;
		}
	}

	/** What is to be read there; null when no station is near */
	public describe(x: number, z: number, scale: number, now: StationNow, driven: Owned | null): CardView | null {
		if (this.getAway(x, z, scale) > ReadReach) {
			return null;
		}

		const {words, filling, waiting} = this;
		const title = words.name;

		if (now.isGone) {
			return {title, aside: '', note: words.gone, buttons: []};
		}

		const queue = now.hasQueue && waiting.length > 0 ? fillIn(words.queue, waiting.length) : '';

		if (filling) {
			const ahead = now.hasQueue ? countAhead(this.fuel, filling.waited, waiting.length) : 0;

			return {title, aside: '', note: ahead > 0 ? fillIn(words.ahead, ahead) : words.filling, buttons: []};
		}

		const canFill = this.canFill(x, z, scale, now, driven) && this.getTank(driven) < Full;

		return {
			// seen from the road one is not at the pumps yet (W8)
			title, aside: queue, note: canFill || driven && this.getAway(x, z, scale) < PumpReach ? '' : words.open,
			buttons: canFill ? [{key: 'J', title: words.fill, note: `${words.tank} ${Math.ceil(this.getTank(driven) * 100)}%`, run: (): void => {
				this.filling = {waited: 0};
			}}] : []
		};
	}
}
