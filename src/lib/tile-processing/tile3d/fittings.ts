import type {BalconyPlace, ShutterPlace, WallStrip, WindowPlace, RoofPlace, RoofRoom} from "../../../../mapmoor/buildings";
import {AddonRules, chooseAddons, TileOrigin, WallRoom} from "~/lib/tile-processing/tile3d/wallAddons";
import {chooseShutters} from "~/lib/tile-processing/tile3d/wallShutters";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";
import SeededRandom from "~/lib/math/SeededRandom";

// Windows, cages, air conditioners, and on the roof water tanks, stair houses and tin rooms, on the plain blocks of the map (#1330). Where one may hang is worked out by mapmoor
// (`findWallPlaces`); here is which of the parts goes there and how often. Runs in the worker, and the same house always gets the same

/** `fittings` of config.json */
export interface FittingRules extends AddonRules {
	/** Degrees; outside of these the blocks stay plain. Null for everywhere */
	where: {south: number; north: number; west: number; east: number}[] | null;
	/** Share of the houses with cages on their windows, and of the windows on such a house */
	cagedHouses: number;
	cages: number;
	/** Share of the windows with an air conditioner beside them, and of these the kind that goes through the wall */
	coolers: number;
	boxed: number;
	/** Share of the flat roofs with a water tank, and of the tanks that lie down */
	tanks: number;
	lying: number;
	/** Share of the flat roofs with room for it that have a stair house, and of the homes with a room of sheet metal up there */
	stairHouses: number;
	tinRooms: number;
	/** Rolling shutters in the place of the painted ones */
	shutters?: boolean;
	/** Meters over the ground: above it nothing is hung, nobody sees it from the street */
	highest: number;
}

/** The order is the number a fitting has in its tile: only ever added to */
export const FittingKinds = [
	'windowWide', 'windowHalf', 'windowBath', 'windowWideCaged', 'windowHalfCaged', 'coolerSplit', 'coolerBox', 'tank', 'tankFlat',
	'stairHouse', 'tinRoom', 'balcony', 'pipe', 'shutter'
] as const;
export type FittingKind = typeof FittingKinds[number];

/** Of each: kind, x, y, z, turn, and how much wider and higher than the model it is */
export const FittingNumbers = 7;

export interface TileFittings {
	/** `FittingNumbers` for each, x and z in the tile */
	places: Float32Array;
	/** Two for each: the building, as in `idBuffer` */
	buildings: Uint32Array;
}

/** Pictures with a window in them: where its frame is in one repetition of the picture, without the lintel and the sill. Read off the masks */
const Wide = {from: 0.244, to: 0.756, bottom: 0.261, top: 0.742};
const Tall = {from: 0.292, to: 0.708, bottom: 0.222, top: 0.782};
const Painted: Record<number, typeof Wide> = {
	[ExtrudedTextures.FacadePlasterWindow]: Wide,
	[ExtrudedTextures.FacadeBlockWindow]: Wide,
	[ExtrudedTextures.FacadeTileWindow]: Wide,
	[ExtrudedTextures.FacadePebbleWindow]: Wide,
	[ExtrudedTextures.FacadeStoneWindow]: Wide,
	[ExtrudedTextures.FacadeBrickWindow]: Tall,
	[ExtrudedTextures.FacadeWoodWindow]: Tall
};
/** The rectangle mapmoor gives: parts of one repetition too, the widest of the pictures */
const Given = {from: 0.22, to: 0.78, bottom: 0.19, top: 0.81};

/** As the models are, meters */
export const WindowSizes = {windowWide: [2.4, 1.4], windowHalf: [1.2, 1.4], windowBath: [0.7, 0.6]} as const;
/** A little more than the painted one, or a line of it would show */
const Over = 1.03;
/** A model is not made wider or higher than so many times, nor less: then the painted window stays */
const Stretch = [0.55, 1.7];
/** What sticks out into the street is above people's heads, meters */
export const AboveHeads = 2.3;
/** How far a cage and a cooler come out of the wall, and how wide a cooler is, with room beside it */
const CageOut = 0.85;
const CoolerOut = 0.6;
const CoolerWidth = 1.04;
const CageBeside = 0.24;
/** The raised frame around a window: so far beside it, meters */
const TrimBeside = 0.12;
/** From the foot of the window up to the middle of the cooler */
const CoolerUp = 0.45;

/** What only some roofs have room for, in the order in which mapmoor is asked (`rooms`). As they are seen from above, eaves and all, meters */
const RoomKinds = ['stairHouse', 'tinRoom'] as const;
export const RoomSizes: Record<typeof RoomKinds[number], {width: number; depth: number}> = {
	stairHouse: {width: 3.28, depth: 3.84}, tinRoom: {width: 4.6, depth: 5.94}
};
export const Rooms = RoomKinds.map(kind => RoomSizes[kind]);
/** A tank takes so much around its middle, and a person gets by between the things on a roof. Meters */
const TankRadius = 1.05;
const RoofGap = 0.5;
/** They stand on the roof, whatever becomes of the walls below */
export const isOnRoof = (kind: FittingKind): boolean => /^(tank|stairHouse|tinRoom)/.test(kind);

export const isWindowPicture = (textureId: number): boolean => textureId in Painted;

export interface Building {
	id: readonly [number, number];
	/** Nobody lives there: no cages, no coolers */
	isHome: boolean;
}

export interface Fitting {
	kind: FittingKind;
	x: number;
	y: number;
	z: number;
	rotation: number;
	wider: number;
	higher: number;
	building: Building['id'];
}

/** One number for a place on a house, whatever order the windows come in */
const getSeed = (id: number, x: number, y: number, z: number): number => (
	(Math.imul(id, 31) + Math.imul(Math.round(x / 2), 73856093) + Math.imul(Math.round(y / 2), 19349663) + Math.imul(Math.round(z / 2), 83492791)) & 0x7fffffff
);

interface Footprint {
	x: number;
	z: number;
	rotation: number;
	/** To both sides of its middle */
	wide: number;
	deep: number;
}

/** Two rectangles that are less than `gap` apart. Those of one roof are parallel: in the directions of the one both are boxes */
function isTouching(a: Footprint, b: Footprint, gap: number): boolean {
	const [c, s] = [Math.cos(a.rotation), Math.sin(a.rotation)];
	const [dx, dz] = [b.x - a.x, b.z - a.z];
	const isTurned = Math.abs(Math.cos(b.rotation - a.rotation)) < 0.5;
	const [wide, deep] = isTurned ? [b.deep, b.wide] : [b.wide, b.deep];

	return Math.abs(c * dx - s * dz) < a.wide + wide + gap && Math.abs(s * dx + c * dz) < a.deep + deep + gap;
}

function pickWindow(width: number, height: number): {kind: 'windowWide' | 'windowHalf' | 'windowBath'; wider: number; higher: number} | null {
	const fits = (Object.keys(WindowSizes) as (keyof typeof WindowSizes)[]).map(kind => {
		const [wider, higher] = [width / WindowSizes[kind][0] * Over, height / WindowSizes[kind][1] * Over];

		return {kind, wider, higher, off: Math.abs(Math.log(wider)) + Math.abs(Math.log(higher))};
	}).filter(({wider, higher}) => [wider, higher].every(s => s >= Stretch[0] && s <= Stretch[1]));

	return fits.sort((a, b) => a.off - b.off)[0] ?? null;
}

/**
 * @param scale map units in a meter
 * @param origin where the tile lies on the map
 * @param buildings the same order as the pieces that were given to `findWallPlaces`
 */
export function chooseFittings(
	{windows, roofs, rooms = [], balconies = [], strips = [], shutters = []}: {
		windows: WindowPlace[]; roofs: RoofPlace[]; rooms?: RoofRoom[]; balconies?: BalconyPlace[]; strips?: WallStrip[]; shutters?: ShutterPlace[];
	}, buildings: Building[], rules: FittingRules, scale: number, origin: TileOrigin = [0, 0]
): Fitting[] {
	const fittings: Fitting[] = [];
	const walls = new WallRoom(scale);
	const fronts = rules.shutters ? chooseShutters(shutters, buildings, walls) : [];
	const addons = chooseAddons({windows, balconies, strips}, buildings, rules, walls, ({width, textureId}) => (
		Painted[textureId] ? width / (Given.to - Given.from) * (Painted[textureId].to - Painted[textureId].from) : Infinity
	), origin);
	const ofHouse = (piece: number): SeededRandom => new SeededRandom(buildings[piece].id[0]);

	for (const [i, {piece, x, y, z, rotation, width, height, right, left, out, lift, textureId}] of windows.entries()) {
		// A balcony has its own door there
		if (addons.covered.has(i)) {
			continue;
		}

		const {id, isHome} = buildings[piece];
		const frame = Painted[textureId];
		const [across, up] = [width / (Given.to - Given.from), height / (Given.top - Given.bottom)];
		const window = lift < rules.highest && frame ? pickWindow(across * (frame.to - frame.from), up * (frame.top - frame.bottom)) : null;

		if (!window) {
			continue;
		}

		const rnd = new SeededRandom(getSeed(id[0], origin[0] + x, y, origin[1] + z));
		const [cage, cooler, box] = [rnd.generate(), rnd.generate(), rnd.generate()];
		const foot = y + up * (frame.bottom - Given.bottom) * scale;
		const margin = across * (frame.from - Given.from);
		const isHigh = isHome && lift > AboveHeads;
		const half = window.wider * WindowSizes[window.kind][0] / 2;
		const isCaged = isHigh && out >= CageOut && window.kind !== 'windowBath' && Math.min(left, right) + margin >= CageBeside &&
			ofHouse(piece).generate() < rules.cagedHouses && cage < rules.cages &&
			walls.isFree({piece, x, y: foot, z, rotation}, [half + CageBeside, half + CageBeside, 0.2, height]);

		fittings.push({
			kind: isCaged ? `${window.kind}Caged` as FittingKind : window.kind, x, y: foot, z, rotation,
			wider: window.wider, higher: window.higher, building: id
		});

		const beside = isCaged ? CageBeside : TrimBeside + 0.03;

		// Only to the right of a window: what is to its left belongs to the next one, which may have a cage
		if (isHigh && cooler < rules.coolers && out >= CoolerOut && right + margin >= beside + CoolerWidth + CageBeside) {
			const far = (width / 2 - margin + beside + CoolerWidth / 2) * scale;

			const at = {piece, x: x + Math.cos(rotation) * far, y: foot + CoolerUp * scale, z: z - Math.sin(rotation) * far, rotation};

			if (walls.isFree(at, [CoolerWidth / 2, CoolerWidth / 2, 0.4, 0.7])) {
				fittings.push({
					kind: box < rules.boxed ? 'coolerBox' : 'coolerSplit', x: at.x, y: at.y, z: at.z, rotation, wider: 1, higher: 1, building: id
				});
			}
		}

	}

	const taken = new Map<number, Footprint[]>();

	for (const {piece, x, y, z, rotation, room} of rooms) {
		const kind = RoomKinds[room];
		const {id, isHome} = buildings[piece];
		const lots = ofHouse(piece);
		const lot = Array.from({length: 5 + room}, () => lots.generate()).pop();
		const others = taken.get(piece) ?? [];
		const own = {x, z, rotation, wide: RoomSizes[kind].width / 2 * scale, deep: RoomSizes[kind].depth / 2 * scale};

		if (lot < (kind === 'tinRoom' ? isHome ? rules.tinRooms : 0 : rules.stairHouses) && !others.some(other => isTouching(own, other, RoofGap * scale))) {
			fittings.push({kind, x, y, z, rotation, wider: 1, higher: 1, building: id});
			taken.set(piece, [...others, own]);
		}
	}

	const done = new Map<number, number>();

	for (const {piece, x, y, z, rotation} of roofs) {
		const tank = {x, z, rotation, wide: TankRadius * scale, deep: TankRadius * scale};

		if (taken.get(piece)?.some(other => isTouching(tank, other, RoofGap * scale))) {
			continue;
		}

		const rnd = ofHouse(piece);
		const [, has, lies, more] = [rnd.generate(), rnd.generate(), rnd.generate(), rnd.generate()];
		const count = done.get(piece) ?? 0;

		// A second one on some of the larger roofs
		if (has < rules.tanks && count < (more < 0.35 ? 2 : 1)) {
			fittings.push({
				kind: (lies < rules.lying) === (count === 0) ? 'tankFlat' : 'tank', x, y, z, rotation, wider: 1, higher: 1, building: buildings[piece].id
			});
			done.set(piece, count + 1);
		}
	}

	return fittings.concat(addons.fittings, fronts);
}

export function packFittings(fittings: Fitting[]): TileFittings {
	return {
		places: new Float32Array(fittings.flatMap(({kind, x, y, z, rotation, wider, higher}) => (
			[FittingKinds.indexOf(kind), x, y, z, rotation, wider, higher]
		))),
		buildings: new Uint32Array(fittings.flatMap(({building}) => [...building]))
	};
}

/** Is any of it in this tile? Degrees */
export const isFitted = ({where}: FittingRules, box: {south: number; north: number; west: number; east: number}): boolean => (
	where === null || where.some(({south, north, west, east}) => south < box.north && north > box.south && west < box.east && east > box.west)
);
