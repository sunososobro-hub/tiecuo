import type {ShopKindName} from "../../../../lib/game/shopKinds";
import ShopLine, {LinePerson, LineWish, planLine, Spot} from "../../../../lib/game/story/shopLine";
import type {StoreFront} from "../../../systems/StoreSystem";

/** Metres: a line this near is there, and a nearer shop takes over once it is nearer by so much */
const Reach = 60;
const Nearer = 10;
/** Seconds between two looks at which shop it is */
const LookEvery = 0.5;
/** Metres: from here on one hears what they say */
const Hearing = 7;

/** Kinds of buildings that sell what the bag takes */
const Sells: ShopKindName[] = ['supermarket', 'convenience', 'retail', 'hypermarket', 'breakfast'];

export interface ShopCrowdPlace {
	getFronts(x: number, z: number, reach: number): StoreFront[];
	/** Nobody stands in a wall or on the road */
	isFree(x: number, z: number): boolean;
	/** The way one looks: atan2(dx, dz) */
	getHeading(): number;
	/** The same person always has the same looks */
	lookOf(id: string): number;
}

/** The people at the door of the nearest shop (#1148, W3). One shop at a time: they are taken from the places of the crowd */
export default class ShopCrowd {
	private shop: StoreFront = null;
	private line: ShopLine = null;
	private wait: number = 0;

	public constructor(private readonly place: ShopCrowdPlace) {
	}

	public get people(): LinePerson[] {
		return this.line?.people ?? [];
	}

	public clear(): void {
		this.shop = this.line = null;
		this.wait = 0;
	}

	/** @param getWish what is going on before the shop with this number; null for one that sells nothing */
	public update(x: number, z: number, scale: number, seconds: number, getWish: (id: number) => LineWish | null): void {
		this.wait -= seconds;

		if (this.wait <= 0) {
			this.wait = LookEvery;
			this.look(x, z, scale, getWish);
		}

		if (!this.line) {
			return;
		}

		const wish = getWish(this.shop.id) ?? {people: 0, isSelling: false, isQuarrel: false};
		const heading = this.place.getHeading();

		this.line.update(seconds, wish, {x, z}, ({x: px, z: pz}: Spot) => (
			Math.cos(Math.atan2(px - x, pz - z) - heading) > 0.3
		));
	}

	private look(x: number, z: number, scale: number, getWish: (id: number) => LineWish | null): void {
		const away = (shop: StoreFront): number => Math.hypot(shop.x - x, shop.z - z) / scale;
		const near = this.place.getFronts(x, z, Reach)
			.filter(({kind, id}) => Sells.includes(kind) && getWish(id))
			.sort((a, b) => away(a) - away(b));

		if (this.shop && !near.some(({id}) => id === this.shop.id)) {
			this.clear();
		}

		const [next] = near;

		if (!next || next.id === this.shop?.id || this.shop && away(next) > away(this.shop) - Nearer) {
			return;
		}

		const wish = getWish(next.id);

		if (wish.people === 0) {
			return;
		}

		const plan = planLine(next, this.place.isFree, wish.people);

		// a shop without room before it: the next one then
		this.shop = next;
		this.line = plan && new ShopLine(`line ${next.id}`, plan, this.place.lookOf);
		this.line?.fill(wish);
	}

	/** Is one near enough to hear them */
	public isHeard(x: number, z: number, scale: number): boolean {
		return this.people.some(one => Math.hypot(one.x - x, one.z - z) < Hearing * scale);
	}
}
