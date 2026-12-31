import SeededRandom from "~/lib/math/SeededRandom";
import {AverageHouseholdSize, getHouseholds, LedgerBuilding} from "./households";

// The book of food and weapons in all of Taiwan (#36). Nothing is made and nothing goes bad: stock only goes down.
// What a home or shop started with follows from its OSM id and the world seed, so only what was taken and how many
// days people have been sheltering are kept. 估: everybody eats 1 人天 a day out of their own home, shops are not eaten.
// Food is counted in 人天 (what one person needs for one day). Every amount and count here is 估, a guess.

export const SupplyKinds = ['meal', 'snack', 'drink', 'knife', 'tool', 'gun', 'ammo', 'medicine'] as const;
export type SupplyKind = typeof SupplyKinds[number];
export const FoodKinds: SupplyKind[] = ['meal', 'snack', 'drink'];
export type Supplies = Record<SupplyKind, number>;

export type ShopType = 'convenience' | 'supermarket' | 'hardware' | 'police' | 'military' | 'pharmacy' | 'grocery' | 'market' | 'breakfast';

/** 估：最少和最多，每個數字出現的機會一樣 */
type Range = [number, number];
type Ranges = Partial<Record<SupplyKind, Range>>;

/** 估：家裡每個人的存糧（主食、餅乾零食、飲料，單位人天） */
const HomeFoodPerPerson: Ranges = {meal: [2, 8], snack: [0, 3], drink: [0, 3]};
/** 估：每戶的菜刀、工具 */
const HomeWeapons: Ranges = {knife: [1, 3], tool: [0, 2]};

/** 估：每戶的藥（份，一份處理一次傷口） */
const HomeMedicine: Ranges = {medicine: [0, 2]};
/** 估：幾成的房子沒有人回來（人在外地），屋裡的東西沒人吃 */
const EmptyShare = 0.3;

/** 估：一家店的庫存 */
export const ShopStock: Record<ShopType, Ranges> = {
	convenience: {meal: [200, 600], snack: [200, 600], drink: [300, 900], knife: [0, 4]},
	supermarket: {meal: [3000, 9000], snack: [1000, 3000], drink: [1500, 4500], knife: [10, 50]},
	hardware: {knife: [10, 50], tool: [100, 400]},
	police: {tool: [10, 30], gun: [5, 25], ammo: [100, 900]},
	pharmacy: {medicine: [50, 300]},
	grocery: {meal: [100, 400], snack: [50, 300], drink: [100, 500], knife: [0, 4]},
	market: {meal: [500, 2000], snack: [200, 800], drink: [100, 400], knife: [5, 30]},
	breakfast: {meal: [30, 120], drink: [50, 200], knife: [1, 4]},
	military: {meal: [2000, 10000], drink: [1000, 5000], knife: [50, 150], gun: [200, 1000], ammo: [10000, 90000]}
};

/** 全台約 994 萬戶（#27） */
export const TaiwanHouseholds = 9940000;
/** 估：全台各類店家數。之後可以換成 OSM 實際數到的 */
export const TaiwanShopCounts: Record<ShopType, number> = {
	convenience: 13000,
	supermarket: 3000,
	hardware: 6000,
	police: 1500,
	military: 300,
	pharmacy: 8000,
	grocery: 10000,
	market: 2000,
	breakfast: 20000
};

/** A home (all households of one building together) or a shop */
export type Site = {building: LedgerBuilding} | {shop: ShopType; id: number; osmType?: number};

/** Plain JSON, so it can be saved as it is */
export interface SupplyLedger {
	worldSeed: number;
	/** What has been taken, by site key */
	taken: Record<string, Partial<Supplies>>;
	/** Days people have been sheltering at home, parts of a day too; a book saved before this has none */
	days?: number;
	/** Share of what a shop began with that others have bought by now (#1148); without it nobody else buys. Not kept */
	sold?: (shop: string, kind: SupplyKind) => number;
}

export function createSupplyLedger(worldSeed: number = 0): SupplyLedger {
	return {worldSeed, taken: {}};
}

/** The one book of this game: whoever takes food or weapons takes it from here */
export const gameSupplies = createSupplyLedger();

/** 全台食物 as the screen shows it, a guess: the screen marks it so */
export function formatFood(supplies: Supplies): string {
	return `約 ${(totalFood(supplies) / 1e8).toFixed(2)} 億人天`;
}

/** 全台的槍和子彈，一行寫完，同樣是估的（「約」） */
export function formatArms(supplies: Supplies): string {
	const tenThousands = (n: number): string => `約 ${Math.round(n / 1e4)} 萬`;

	return `槍${tenThousands(supplies.gun)}・彈${tenThousands(supplies.ammo)}`;
}

/** The site of a place found on the map, or null when it keeps no stock (a school, a spring) */
export function shopSite({shop, id, osmType}: {shop?: ShopType; id: number; osmType?: number}): Site | null {
	return shop ? {shop, id, osmType} : null;
}

function emptySupplies(): Supplies {
	return {meal: 0, snack: 0, drink: 0, knife: 0, tool: 0, gun: 0, ammo: 0, medicine: 0};
}

/** Shops are kept apart from the homes: the same OSM object can be both a building and a shop */
export function siteKey(site: Site): string {
	const {id, osmType = 0} = 'building' in site ? site.building : site;

	return `${'building' in site ? 'home' : site.shop}/${osmType}/${id}`;
}

function createRandom(key: string, worldSeed: number): SeededRandom {
	// FNV-1a
	let hash = 0x811C9DC5 ^ worldSeed;

	for (let i = 0; i < key.length; i++) {
		hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
	}

	return new SeededRandom(Math.imul(hash ^ (hash >>> 16), 0x85EBCA6B));
}

function add(supplies: Supplies, ranges: Ranges, rnd: SeededRandom, times: number = 1): void {
	for (const kind of SupplyKinds) {
		const range = ranges[kind];

		if (range) {
			const [min, max] = range;
			supplies[kind] += times * (min + Math.floor(rnd.generate() * (max - min + 1)));
		}
	}
}

/** A home nobody came back to */
export function isEmptyHome(building: LedgerBuilding, worldSeed: number = 0): boolean {
	return createRandom(`empty/${siteKey({building})}`, worldSeed).generate() < EmptyShare;
}

export function getInitialSupplies(site: Site, worldSeed: number = 0): Supplies {
	const supplies = emptySupplies();
	const rnd = createRandom(siteKey(site), worldSeed);

	if ('shop' in site) {
		add(supplies, ShopStock[site.shop], rnd);
		return supplies;
	}

	for (const household of getHouseholds(site.building, worldSeed)) {
		add(supplies, HomeFoodPerPerson, rnd, household.residents.length);
		add(supplies, HomeWeapons, rnd);
	}

	// its own dice, so what was in the homes before medicine stays the same
	const medicine = createRandom(`medicine/${siteKey(site)}`, worldSeed);

	for (const _household of getHouseholds(site.building, worldSeed)) {
		add(supplies, HomeMedicine, medicine);
	}

	return supplies;
}

/** Only goes forward: what has been eaten does not come back */
export function setDaysSheltered(ledger: SupplyLedger, days: number): void {
	ledger.days = Math.max(ledger.days ?? 0, days || 0);
}

/** Takes `portions` 人天 of food out of `supplies`: meals first, then snacks, then drinks */
function eatFrom(supplies: Supplies, portions: number): void {
	for (const kind of FoodKinds) {
		const eaten = Math.min(supplies[kind], portions);
		supplies[kind] -= eaten;
		portions -= eaten;
	}
}

export function getSupplies(ledger: SupplyLedger, site: Site): Supplies {
	const supplies = getInitialSupplies(site, ledger.worldSeed);
	const taken = ledger.taken[siteKey(site)] ?? {};

	if ('shop' in site && ledger.sold) {
		for (const kind of SupplyKinds) {
			supplies[kind] -= Math.ceil(supplies[kind] * Math.min(1, Math.max(0, ledger.sold(siteKey(site), kind))));
		}
	}

	for (const kind of SupplyKinds) {
		supplies[kind] = Math.max(0, supplies[kind] - (taken[kind] ?? 0));
	}

	if ('building' in site && ledger.days && !isEmptyHome(site.building, ledger.worldSeed)) {
		const residents = getHouseholds(site.building, ledger.worldSeed)
			.reduce((sum, household) => sum + household.residents.length, 0);

		eatFrom(supplies, Math.floor(residents * ledger.days));
	}

	return supplies;
}

/** Takes up to `amount` whole units and returns how many there really were. This is the only way the book changes */
export function takeSupplies(ledger: SupplyLedger, site: Site, kind: SupplyKind, amount: number): number {
	const got = Math.min(getSupplies(ledger, site)[kind], Math.max(0, Math.floor(amount) || 0));

	if (got > 0) {
		const key = siteKey(site);
		const taken = ledger.taken[key] ?? (ledger.taken[key] = {});
		taken[kind] = (taken[kind] ?? 0) + got;
	}

	return got;
}

function average(range: Range | undefined): number {
	return range ? (range[0] + range[1]) / 2 : 0;
}

/** 估：所有的家，或所有的店，末日開始時有多少 */
function getTaiwanStock(where: 'homes' | 'shops'): Supplies {
	const supplies = emptySupplies();

	for (const kind of SupplyKinds) {
		let total = 0;

		if (where === 'homes') {
			total = TaiwanHouseholds *
				(average(HomeFoodPerPerson[kind]) * AverageHouseholdSize + average(HomeWeapons[kind]) + average(HomeMedicine[kind]));
		} else {
			for (const shop of Object.keys(ShopStock) as ShopType[]) {
				total += TaiwanShopCounts[shop] * average(ShopStock[shop][kind]);
			}
		}

		supplies[kind] = Math.round(total);
	}

	return supplies;
}

/** 估：末日開始時全台有多少 */
export function getTaiwanInitialSupplies(): Supplies {
	const supplies = getTaiwanStock('homes');
	const shops = getTaiwanStock('shops');

	for (const kind of SupplyKinds) {
		supplies[kind] += shops[kind];
	}

	return supplies;
}

/** 全台還剩多少：開始的估計值減掉帳上拿走的和家裡吃掉的 */
export function getTaiwanSupplies(ledger: SupplyLedger): Supplies {
	const homes = getTaiwanStock('homes');
	const shops = getTaiwanStock('shops');

	for (const [key, taken] of Object.entries(ledger.taken)) {
		const supplies = key.startsWith('home/') ? homes : shops;

		for (const kind of SupplyKinds) {
			supplies[kind] = Math.max(0, supplies[kind] - (taken[kind] ?? 0));
		}
	}

	eatFrom(homes, Math.floor(TaiwanHouseholds * AverageHouseholdSize * (ledger.days ?? 0)));

	for (const kind of SupplyKinds) {
		homes[kind] += shops[kind];
	}

	return homes;
}

export function totalFood(supplies: Supplies): number {
	return FoodKinds.reduce((sum, kind) => sum + supplies[kind], 0);
}
