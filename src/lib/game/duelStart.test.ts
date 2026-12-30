import {findApart, Land} from "./duelStart";

const flat = (canStand: Land['canStand'] = (): boolean => true): Land => ({getHeight: () => 0, canStand});
const start = {x: 100, z: 200};
const far = (spot: {x: number; z: number}): number => Math.hypot(spot.x - start.x, spot.z - start.z);

test('the zombie starts so far off, on the wanted side when there is room', () => {
	const spot = findApart(flat(), start, 60, 0, 2);
	expect(spot).toEqual({x: 220, z: 200});
});

test('not on water or in a house, nor behind either: another side', () => {
	// water or a house from 20 m east on
	const spot = findApart(flat(x => x < 140), start, 60, 0, 2);
	expect(far(spot)).toBeCloseTo(120);
	expect(spot.x).toBeLessThan(140);
});

test('not down a quay wall', () => {
	const land: Land = {getHeight: x => x > 110 ? -3 : 0, canStand: () => true};
	expect(findApart(land, start, 60, 0, 1).x).toBeLessThanOrEqual(110);
});

test('nearer when the place is small, null when there is nowhere', () => {
	expect(far(findApart(flat((x, z) => Math.hypot(x - 100, z - 200) < 35), start, 60, 0, 1))).toBeCloseTo(30);
	expect(findApart(flat(() => false), start, 60, 0, 1)).toBeNull();
});
