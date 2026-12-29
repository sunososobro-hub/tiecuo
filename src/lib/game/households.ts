import SeededRandom from "~/lib/math/SeededRandom";

// The book of who lives where: building -> households -> people (#30). Nothing is stored or made up front:
// the same building and world seed always give the same people, so only the buildings around a player are asked for.
// Numbers marked 估 are guesses, not statistics.

/** 全台約 2,320 萬人、994 萬戶（#27 查的，沒複核） */
export const AverageHouseholdSize = 2.33;
/** 估：一戶 1 到 6 人的比例，湊成平均 2.33 人 */
export const HouseholdSizeShares = [0.335, 0.28, 0.185, 0.14, 0.04, 0.02];

// 估：房型和一棟幾戶。面積是一層的建物輪廓，單位平方公尺
/** 比這小的是棚子、倉庫，沒人住 */
const MinHomeArea = 25;
/** 兩層以下又比這大的，當工廠、賣場，沒人住 */
const MaxLowRiseHomeArea = 600;
/** 透天：輪廓不超過這麼大、不超過這麼多層，一棟一戶 */
const TownhouseMaxArea = 160;
const TownhouseMaxLevels = 5;
/** 透天裡住兩戶（分層出租、兩代分戶）的比例 */
const SecondHouseholdShare = 0.1;
/** 大樓：這麼多層起 */
const HighRiseMinLevels = 7;
/** 一戶佔的樓地板（含公設） */
const ApartmentUnitArea = 110;
const HighRiseUnitArea = 130;

/**
 * 估：OpenStreetMap 上標了這些用途的建物沒人住（學校、工廠、廟、醫院、公家、棚子）。
 * 沒標用途的照大小猜；商業、店面常常樓上住人，不列
 */
export const NonHomeKinds = [
	'school', 'kindergarten', 'college', 'university', 'sports_hall', 'sports_centre', 'gymnasium',
	'industrial', 'warehouse', 'factory', 'manufacture', 'storage_tank', 'silo', 'hangar',
	'temple', 'shrine', 'church', 'chapel', 'mosque', 'cathedral',
	'hospital', 'office', 'government', 'public', 'civic', 'train_station', 'transportation', 'supermarket',
	'parking', 'garage', 'garages', 'shed', 'roof', 'hut', 'greenhouse', 'barn', 'farm_auxiliary', 'stable', 'sty',
	'cowshed', 'toilets', 'service', 'ruins'
];

export type HomeType = 'none' | 'townhouse' | 'apartment' | 'highrise';

export interface LedgerBuilding {
	/** OSM id (or the map's own id for added footprints) */
	id: number;
	/** OSM ids are only unique within one kind */
	osmType?: number;
	/** Footprint of the whole building, not of the part inside one tile */
	area: number;
	levels: number;
	/** Its use on the map says nobody lives there, see `NonHomeKinds` */
	noHome?: boolean;
}

export interface Resident {
	/** Stable name of this one person: building, household, member */
	id: string;
	buildingId: number;
	household: number;
}

export interface Household {
	/** Index within the building */
	index: number;
	residents: Resident[];
}

export function getHomeType({area, levels, noHome}: LedgerBuilding): HomeType {
	if (noHome || area < MinHomeArea || (levels <= 2 && area > MaxLowRiseHomeArea)) {
		return 'none';
	}

	if (levels >= HighRiseMinLevels) {
		return 'highrise';
	}

	return area <= TownhouseMaxArea && levels <= TownhouseMaxLevels ? 'townhouse' : 'apartment';
}

/** Not the plain id: getTaiwanBuildingStyle already draws from that, and the two must not move together */
function createRandom({id, osmType = 0}: LedgerBuilding, worldSeed: number): SeededRandom {
	let hash = Math.imul((id % 0x100000000) ^ 0x484F4D45, 0x9E3779B1);
	hash = Math.imul(hash ^ (hash >>> 16) ^ worldSeed ^ Math.imul(osmType + 1, 0x85EBCA6B), 0xC2B2AE35);

	return new SeededRandom(hash ^ (hash >>> 13));
}

function getHouseholdCount(building: LedgerBuilding, rnd: SeededRandom): number {
	const type = getHomeType(building);

	if (type === 'none') {
		return 0;
	}

	if (type === 'townhouse') {
		return rnd.generate() < SecondHouseholdShare ? 2 : 1;
	}

	// 估：一樓當店面、大廳，不住人
	const floors = Math.max(1, Math.round(building.levels) - 1);
	const unitArea = type === 'highrise' ? HighRiseUnitArea : ApartmentUnitArea;

	return Math.max(1, Math.round(building.area / unitArea)) * floors;
}

function getHouseholdSize(random: number): number {
	let sum = 0;

	for (let i = 0; i < HouseholdSizeShares.length; i++) {
		sum += HouseholdSizeShares[i];

		if (random < sum) {
			return i + 1;
		}
	}

	return HouseholdSizeShares.length;
}

export function getHouseholds(building: LedgerBuilding, worldSeed: number = 0): Household[] {
	const rnd = createRandom(building, worldSeed);
	const count = getHouseholdCount(building, rnd);
	const prefix = `${building.osmType ?? 0}/${building.id}`;

	return Array.from({length: count}, (_, index) => ({
		index,
		residents: Array.from({length: getHouseholdSize(rnd.generate())}, (_, member) => ({
			id: `${prefix}/${index}/${member}`,
			buildingId: building.id,
			household: index
		}))
	}));
}
