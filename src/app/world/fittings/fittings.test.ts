import * as config from "~/resources/config.json";
import {Building, chooseFittings, FittingKinds, FittingNumbers, FittingRules, isFitted, isWindowPicture, packFittings, RoomSizes, WindowSizes} from "~/lib/tile-processing/tile3d/fittings";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";
import getFittingRules from "~/app/world/fittings/fittingRules";
import isInDoorway from "~/app/world/fittings/isInDoorway";
import type {WindowPlace} from "../../../../mapmoor/buildings";

const Scale = 1.1;
const all: FittingRules = {where: null, cagedHouses: 1, cages: 1, coolers: 1, boxed: 0, tanks: 1, lying: 0, stairHouses: 1, tinRooms: 1, highest: 30};
const house: Building = {id: [7, 0], isHome: true};
/** One of a wall with a window every 4 m and floors of 3.3 m, on the wall z = 0 that looks to +z */
const place = (more: Partial<WindowPlace> = {}): WindowPlace => ({
	piece: 0, x: 100, y: 3.927 * Scale, z: 0, rotation: 0, width: 0.56 * 4, height: 0.62 * 3.3, left: 1.76, right: 1.76, out: 1.2, lift: 3.927,
	textureId: ExtrudedTextures.FacadeTileWindow, ...more
});
const choose = (windows: WindowPlace[], rules: FittingRules = all, building = house): ReturnType<typeof chooseFittings> => (
	chooseFittings({windows, roofs: []}, [building], rules, Scale)
);

test('a window covers the painted one, frame and all', () => {
	const [{kind, x, y, wider, higher}] = choose([place()], {...all, cages: 0, coolers: 0});
	const [width, height] = WindowSizes[kind as keyof typeof WindowSizes];

	expect(kind).toBe('windowWide');
	expect(x).toBe(100);
	// the frame is from 0.244 to 0.756 across and from 0.261 to 0.742 up in the picture
	expect(width * wider).toBeGreaterThanOrEqual(0.512 * 4);
	expect(y / Scale).toBeCloseTo(3.3 * 1.261, 2);
	expect(y / Scale + height * higher).toBeGreaterThanOrEqual(3.3 * 1.742);
	// and not much more than that
	expect(width * wider).toBeLessThan(0.55 * 4);
});

test('narrow windows get the narrow model, and what would be drawn out of shape stays painted', () => {
	const tall = place({textureId: ExtrudedTextures.FacadeBrickWindow, width: 0.56 * 3});

	expect(choose([tall], {...all, cages: 0, coolers: 0})[0].kind).toBe('windowHalf');
	expect(choose([place({width: 9})])).toEqual([]);
	expect(choose([place({lift: 40})])).toEqual([]);
});

test('cages and coolers need air in front, room beside them, a home, and people below', () => {
	const kinds = (more: Partial<WindowPlace>, building = house): string[] => choose([place(more)], all, building).map(({kind}) => kind);

	expect(kinds({})).toEqual(['windowWideCaged', 'coolerSplit']);
	expect(kinds({out: 0.7})).toEqual(['windowWide', 'coolerSplit']);
	expect(kinds({out: 0.4})).toEqual(['windowWide']);
	expect(kinds({lift: 0.63})).toEqual(['windowWide']);
	expect(kinds({right: 0.9})).toEqual(['windowWideCaged']);
	expect(kinds({left: 0.05})).toEqual(['windowWide', 'coolerSplit']);
	expect(kinds({}, {...house, isHome: false})).toEqual(['windowWide']);
});

test('a cooler hangs between its window and the next, clear of a cage on either', () => {
	for (const cages of [0, 1]) {
		for (const rotation of [0, 1, 2.5]) {
			const [window, cooler] = choose([place({rotation})], {...all, cages});
			const along = ((cooler.x - window.x) * Math.cos(rotation) - (cooler.z - window.z) * Math.sin(rotation)) / Scale;
			const frame = 0.512 * 4 / 2;

			expect((cooler.x - window.x) * Math.sin(rotation) + (cooler.z - window.z) * Math.cos(rotation)).toBeCloseTo(0);
			expect(along - 0.52).toBeGreaterThan(frame + (cages ? 0.2 : 0.05));
			// the cage of the next one
			expect(along + 0.52).toBeLessThan(4 - frame - 0.2);
		}
	}
});

test('the same house gets the same, in whatever order its windows come', () => {
	const rules = {...all, cagedHouses: 1, cages: 0.5, coolers: 0.5};
	const windows = Array.from({length: 40}, (_, i) => place({x: 100 + i % 8 * 4 * Scale, y: (3.927 + Math.floor(i / 8) * 3.3) * Scale}));
	const sorted = (list: ReturnType<typeof choose>): string[] => list.map(fitting => JSON.stringify(fitting)).sort();
	const first = choose(windows, rules);

	expect(sorted(choose([...windows].reverse(), rules))).toEqual(sorted(first));
	// not all alike
	expect(new Set(first.map(({kind}) => kind)).size).toBe(3);
	expect(sorted(choose(windows, rules, {id: [8, 0], isHome: true}))).not.toEqual(sorted(first));
});

test('one tank on a roof, two on some', () => {
	const roofs = [0, 3, 6].map(x => ({piece: 0, x, y: 10, z: 0, rotation: 0, clear: 1.5}));
	const counts = Array.from({length: 40}, (_, id) => chooseFittings({windows: [], roofs}, [{id: [id + 1, 0], isHome: true}], all, Scale).length);

	expect(new Set(counts)).toEqual(new Set([1, 2]));
	expect(chooseFittings({windows: [], roofs}, [house], {...all, tanks: 0}, Scale)).toEqual([]);
});

test('rooms on a roof stand clear of each other and of the tanks, and only homes have one of sheet metal', () => {
	const at = (x: number, z: number): any => ({piece: 0, x, y: 10, z, rotation: 0});
	const ask = (places: any[], roofs: any[] = [], building = house, rules = all): string[] => (
		chooseFittings({windows: [], roofs, rooms: places}, [building], rules, Scale).map(({kind}) => kind)
	);
	const [stairs, tin] = [{...at(0, 0), room: 0}, {...at(8, 0), room: 1}];

	expect(ask([stairs, tin])).toEqual(['stairHouse', 'tinRoom']);
	expect(ask([stairs, {...tin, x: 4}])).toEqual(['stairHouse']);
	expect(ask([stairs, tin], [], {...house, isHome: false})).toEqual(['stairHouse']);
	expect(ask([stairs, tin], [], house, {...all, stairHouses: 0, tinRooms: 0})).toEqual([]);

	// a tank goes to the next place that is free, one turned the other way needs less room there
	const reach = (RoomSizes.tinRoom.depth / 2 + 1.05 + 0.5) * Scale;

	expect(ask([tin], [at(8, reach - 0.1)])).toEqual(['tinRoom']);
	expect(ask([tin], [at(8, reach - 0.1), at(8, reach + 0.1)])).toEqual(['tinRoom', 'tank']);
	expect(ask([{...tin, rotation: Math.PI / 2}], [at(8, reach - 0.1)])).toEqual(['tinRoom', 'tank']);
});

test('packed for the page', () => {
	const fittings = choose([place(), place({x: 120})]);
	const {places, buildings} = packFittings(fittings);

	expect(places.length).toBe(fittings.length * FittingNumbers);
	expect(buildings.length).toBe(fittings.length * 2);
	expect(FittingKinds[places[0]]).toBe(fittings[0].kind);
	expect(places[FittingNumbers * 2 + 1]).toBe(120);
});

test('a door cut into the wall takes the window there, and no other', () => {
	const interior = {door: {x: 100, z: 0, inX: 0, inZ: -1}, floorHeight: 0};
	const window = {kind: 'windowWideCaged' as const, x: 100, y: 0.9 * Scale, z: 0, wider: 0.85};

	expect(isInDoorway(window, interior, Scale)).toBe(true);
	expect(isInDoorway({...window, x: 101.8}, interior, Scale)).toBe(true);
	expect(isInDoorway({...window, x: 102.2}, interior, Scale)).toBe(false);
	expect(isInDoorway({...window, y: 4 * Scale}, interior, Scale)).toBe(false);
	expect(isInDoorway({...window, z: -8}, interior, Scale)).toBe(false);
	expect(isInDoorway({...window, kind: 'coolerSplit'}, interior, Scale)).toBe(false);
	expect(isInDoorway(window, {door: null, floorHeight: 0}, Scale)).toBe(false);
});

test('the config says where, the address overrules it', () => {
	const {fittings} = config;
	const rules = getFittingRules('', fittings);
	const luzhou = {south: 25.078, north: 25.079, west: 121.479, east: 121.48};
	const yangmei = {south: 24.913, north: 24.914, west: 121.145, east: 121.146};

	expect(fittings.on).toBe(true);
	expect(isFitted(rules, luzhou)).toBe(true);
	expect(isFitted(rules, yangmei)).toBe(true);

	const here = {...fittings, where: [luzhou]};

	expect(isFitted(getFittingRules('', here), luzhou)).toBe(true);
	expect(isFitted(getFittingRules('', here), yangmei)).toBe(false);
	expect(isFitted(getFittingRules('?fittings=all', here), yangmei)).toBe(true);
	expect(getFittingRules('?fittings=0', fittings)).toBeNull();
});

test('every picture with a painted window is known, and nothing else', () => {
	const names = Object.entries(ExtrudedTextures).filter(([name]) => /Window$/.test(name));

	expect(names.length).toBe(7);
	expect(names.every(([, id]) => isWindowPicture(id as number))).toBe(true);
	expect([ExtrudedTextures.FacadeGlass, ExtrudedTextures.FacadeTileWall, ExtrudedTextures.RoofMetal].some(isWindowPicture)).toBe(false);
});
