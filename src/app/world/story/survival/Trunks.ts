// The boots of the cars in the survival story (#1148, W8): one for every car somebody has been in, wherever it was left. What may go in
// and how it is kept is in lib/game/story/trunk.ts
import type {Health} from "../../../../lib/game/health";
import type {Survivor} from "../../../../lib/game/hunger";
import {countTrunk, createTrunk, KeptCar, putIn, sumTrunks, takeOut, Trunk, TrunkNumbers} from "../../../../lib/game/story/trunk";
import {bagLoad} from "../../../../lib/game/hunger";
import {BagSize} from "../../../../lib/game/foraging";
import {fillAll, TrunkWords} from "../../../../lib/game/story/words";
import type {Owned} from "../../../systems/RideSystem";
import {getVehiclePoint} from "../../../vehicles/drive";
import type {CardView} from "./CounterCard";

/** Metres behind the bumper where one stands to open it, and how far around that */
const Behind = 0.55;
const Reach = 1.15;
/** Slower than this it stands, m/s */
const Standing = 0.3;

export interface TrunksPlace {
	getOwned(): readonly Owned[];
	/** Puts a vehicle where it was left */
	bringBack(car: Pick<KeptCar, 'vehicle' | 'x' | 'z' | 'heading' | 'isUp'>): Owned;
	isOnDeck(owned: Owned): boolean;
	save(): void;
}

export default class Trunks {
	private readonly trunks: WeakMap<Owned, Trunk> = new WeakMap();

	public constructor(private readonly place: TrunksPlace, private readonly numbers: TrunkNumbers, private readonly words: TrunkWords) {
	}

	public get(owned: Owned): Trunk {
		if (!this.trunks.has(owned)) {
			this.trunks.set(owned, createTrunk());
		}

		return this.trunks.get(owned);
	}

	/** Of a car that has just been put back */
	public set(owned: Owned, trunk: Trunk): void {
		this.trunks.set(owned, {...trunk});
	}

	/** In all of them together */
	public get total(): Trunk {
		return sumTrunks(this.place.getOwned().map(owned => this.get(owned)));
	}

	public isEmpty(owned: Owned): boolean {
		return countTrunk(this.get(owned)) === 0;
	}

	/** The car whose boot one stands at, on foot. None that rolls */
	private find(x: number, z: number, scale: number): Owned | null {
		const [near] = this.place.getOwned().filter(({vehicle, pose}) => vehicle.type === 'car' && Math.abs(pose.speed) < Standing).map(owned => {
			const [px, pz] = getVehiclePoint(owned.pose, 0, -owned.spec.length / 2 - Behind, scale);

			return {owned, away: Math.hypot(px - x, pz - z) / scale};
		}).filter(({away}) => away < Reach).sort((a, b) => a.away - b.away);

		return near?.owned ?? null;
	}

	public describe(x: number, z: number, scale: number, survivor: Survivor, health: Health): CardView | null {
		const owned = this.find(x, z, scale);

		if (!owned) {
			return null;
		}

		const {title, count, holds, empty, full, put, take, bagFull} = this.words;
		const {size} = this.numbers;
		const trunk = this.get(owned);
		const inside = countTrunk(trunk);
		const carried = bagLoad(survivor, health.medicine);
		const run = (move: () => number) => (): void => {
			if (move() > 0) {
				this.place.save();
			}
		};

		return {
			title, aside: fillAll(count, {n: inside, size}), note: inside ? fillAll(holds, {...trunk}) : empty,
			buttons: [
				{key: 'T', title: put[0], note: inside >= size ? full : fillAll(put[1], {n: carried}),
					run: carried >= 1 && inside < size ? run(() => putIn(trunk, survivor, health, this.numbers)) : null},
				{key: 'B', title: take[0], note: carried >= BagSize ? bagFull : fillAll(take[1], {n: BagSize - carried}),
					run: inside >= 1 && carried < BagSize ? run(() => takeOut(trunk, survivor, health)) : null}
			]
		};
	}
}
